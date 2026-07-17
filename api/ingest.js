// api/ingest.js — POST /api/ingest
// Ingests pipe-delimited DDI ERP .txt files into Neon PostgreSQL
// Auth: x-api-key header    Tenant isolation via tenant_id column
// Idempotent: re-sending the same file replaces existing rows for that tenant

const { getPool } = require("../lib/db.js");
const { getTableName } = require("../lib/table-map.js");

module.exports = async function handler(req, res) {
  // CORS preflight
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-api-key, x-tenant-id");
    return res.status(204).end();
  }

  // CORS headers for all responses
  res.setHeader("Access-Control-Allow-Origin", "*");

  if (req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed — use POST" });
  }

  // Auth
  const apiKey = req.headers["x-api-key"] || req.query.apikey;
  if (!apiKey || apiKey !== process.env.API_KEY) {
    console.log("[INGEST] Rejected — invalid x-api-key");
    return res.status(401).json({ success: false, error: "Unauthorized — invalid or missing x-api-key" });
  }

  const startTime = Date.now();
  let fileName = "unknown";
  let tableName = null;

  try {
    const body = req.body || {};
    fileName = body.filename || "unknown.txt";
    const tenantId = req.headers["x-tenant-id"] || body.tenant_id || "yandb";
    const content = body.content || "";

    console.log(`[INGEST] ${fileName} tenant=${tenantId} size=${content.length}`);

    if (!content.trim()) {
      return res.status(400).json({ success: false, error: "Missing 'content' in request body — file content is empty" });
    }

    // Resolve table name
    tableName = getTableName(fileName);

    // Parse pipe-delimited content
    const lines = content.replace(/\r/g, "").split("\n").filter(l => l.trim());
    if (lines.length < 2) {
      return res.status(400).json({ success: false, error: "Content must have at least a header row and one data row" });
    }

    // First row = headers, normalize column names
    const headers = lines[0].split("|").map(h =>
      h.toLowerCase().replace(/[#.\-\s]+/g, "_").replace(/_+/g, "_").replace(/_$/g, "")
    );

    // Parse data rows into objects
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const vals = lines[i].split("|");
      if (vals.length === 0) continue;
      const isEmpty = vals.every(v => !v || !v.trim());
      if (isEmpty) continue;

      const row = {};
      for (let j = 0; j < headers.length; j++) {
        row[headers[j]] = j < vals.length && vals[j].trim() ? vals[j].trim() : null;
      }
      rows.push(row);
    }

    if (rows.length === 0) {
      return res.status(400).json({ success: false, error: "No data rows found after header" });
    }

    // Check if source data already has a tenant_id column
    const hasTenantCol = headers.includes("tenant_id");

    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // Delete existing rows for this tenant (idempotent: replace, don't duplicate)
      const delResult = await client.query(`DELETE FROM "${tableName}" WHERE tenant_id = $1`, [tenantId]);
      console.log(`[INGEST] ${fileName}: deleted ${delResult.rowCount} existing rows`);

      // Build column list — add tenant_id if not in source data
      const cols = hasTenantCol
        ? headers.map(h => `"${h}"`)
        : [`"tenant_id"`, ...headers.map(h => `"${h}"`)];

      // Batch insert
      const batchSize = 500;
      let loaded = 0;

      for (let start = 0; start < rows.length; start += batchSize) {
        const batch = rows.slice(start, start + batchSize);

        const placeholders = batch.map((_, bi) =>
          `(${cols.map((_, ci) => `$${bi * cols.length + ci + 1}`).join(", ")})`
        ).join(", ");

        const values = [];
        for (const row of batch) {
          if (!hasTenantCol) {
            values.push(tenantId);
          }
          for (const h of headers) {
            values.push(row[h]);
          }
        }

        await client.query(
          `INSERT INTO "${tableName}" (${cols.join(", ")}) VALUES ${placeholders}`,
          values
        );
        loaded += batch.length;
      }

      await client.query("COMMIT");

      const duration = Date.now() - startTime;
      console.log(`[INGEST] ${fileName}: ${loaded} rows loaded in ${duration}ms`);

      return res.status(200).json({
        success: true,
        table: tableName,
        rows_inserted: loaded,
        duration_ms: duration,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    const duration = Date.now() - startTime;
    console.error(`[INGEST] ${fileName}: FAILED — ${err.message}`);
    return res.status(500).json({
      success: false,
      error: err.message,
      file: fileName,
      table: tableName,
      duration_ms: duration,
    });
  }
};
