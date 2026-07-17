// api/query.js — GET /api/query
// Dashboard data queries with predefined endpoints per dashboard tab
// Auth: x-api-key header    Tenant: ?tenant_id= query param (default: yandb)

const { query } = require("../lib/db.js");

// Predefined dashboard queries — parameterized, tenant-isolated
const ENDPOINTS = {
  "gl-summary": {
    sql: `SELECT * FROM nte_gl_group WHERE tenant_id = $1 ORDER BY group_code`,
    description: "GL account group summary",
  },
  "gl-balances": {
    sql: `SELECT * FROM nte_glb WHERE tenant_id = $1 ORDER BY gl_num, fiscal_year LIMIT 200`,
    description: "GL trial balance detail",
  },
  "inventory": {
    sql: `SELECT * FROM nte_inventory_status WHERE tenant_id = $1 ORDER BY prod_num, whse_num LIMIT 200`,
    description: "Inventory status by product/warehouse",
  },
  "inventory-value": {
    sql: `SELECT * FROM nte_inventory_value WHERE tenant_id = $1 ORDER BY prod_num LIMIT 200`,
    description: "Inventory valuation",
  },
  "ar-aging": {
    sql: `SELECT *, (CURRENT_DATE - due_date)::int AS days_overdue FROM nte_accounting_open_ar WHERE tenant_id = $1 ORDER BY days_overdue DESC LIMIT 200`,
    description: "Accounts receivable aging",
  },
  "ap-aging": {
    sql: `SELECT *, (CURRENT_DATE - due_date)::int AS days_overdue FROM nte_accounting_open_ap WHERE tenant_id = $1 ORDER BY days_overdue DESC LIMIT 200`,
    description: "Accounts payable aging",
  },
  "sales": {
    sql: `SELECT * FROM nte_so_h WHERE tenant_id = $1 ORDER BY date DESC LIMIT 200`,
    description: "Sales order headers",
  },
  "sales-detail": {
    sql: `SELECT * FROM nte_so_d WHERE tenant_id = $1 LIMIT 200`,
    description: "Sales order detail lines",
  },
  "invoices": {
    sql: `SELECT * FROM nte_invoice_h WHERE tenant_id = $1 ORDER BY inv_date DESC LIMIT 200`,
    description: "Invoice headers",
  },
  "quotes": {
    sql: `SELECT * FROM nte_quotes_h WHERE tenant_id = $1 ORDER BY date DESC LIMIT 200`,
    description: "Quote headers",
  },
  "po": {
    sql: `SELECT * FROM nte_po_h WHERE tenant_id = $1 ORDER BY po_date DESC LIMIT 200`,
    description: "Purchase order headers",
  },
  "ar-payments": {
    sql: `SELECT * FROM nte_accounting_payments_ar WHERE tenant_id = $1 ORDER BY date DESC LIMIT 200`,
    description: "AR payment history",
  },
  "ap-payments": {
    sql: `SELECT * FROM nte_accounting_payments_ap WHERE tenant_id = $1 ORDER BY check_date DESC LIMIT 200`,
    description: "AP payment history",
  },
  "transfers": {
    sql: `SELECT * FROM nte_inventory_transfers WHERE tenant_id = $1 ORDER BY date DESC LIMIT 200`,
    description: "Inventory transfers",
  },
  "converted": {
    sql: `SELECT * FROM nte_quotes_converted WHERE tenant_id = $1 ORDER BY entry_date DESC LIMIT 200`,
    description: "Converted quotes",
  },
  "po-links": {
    sql: `SELECT * FROM nte_po_links WHERE tenant_id = $1 LIMIT 200`,
    description: "PO to SO links",
  },
  "po-receipts": {
    sql: `SELECT * FROM nte_po_receipts WHERE tenant_id = $1 ORDER BY date DESC LIMIT 200`,
    description: "PO receipts",
  },
  "terms": {
    sql: `SELECT * FROM terms_csv WHERE tenant_id = $1 LIMIT 200`,
    description: "Payment terms",
  },
  "finrep": {
    sql: `SELECT * FROM y_b_gl_finrep WHERE tenant_id = $1 LIMIT 200`,
    description: "GL financial report mapping",
  },
};

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");

  if (req.method !== "GET") {
    return res.status(405).json({ success: false, error: "Method not allowed — use GET" });
  }

  // Auth
  const apiKey = req.headers["x-api-key"] || req.query.apikey;
  if (!apiKey || apiKey !== process.env.API_KEY) {
    return res.status(401).json({ error: "Unauthorized", got: apiKey, keyIsSet: !!process.env.API_KEY, keyValue: process.env.API_KEY});
  }

  try {
    const { endpoint, tenant_id } = req.query;
    const tenantId = tenant_id || "yandb";

    if (!endpoint) {
      const available = Object.entries(ENDPOINTS).map(([k, v]) => ({ endpoint: k, description: v.description }));
      return res.status(200).json({ success: true, available, hint: "Use ?endpoint=<name>&tenant_id=yandb" });
    }

    const ep = ENDPOINTS[endpoint];
    if (!ep) {
      return res.status(400).json({
        success: false,
        error: `Unknown endpoint: ${endpoint}. Available: ${Object.keys(ENDPOINTS).join(", ")}`,
      });
    }

    const result = await query(ep.sql, [tenantId]);

    return res.status(200).json({
      success: true,
      endpoint,
      description: ep.description,
      tenant_id: tenantId,
      rows: result.rows,
      count: result.rowCount,
    });
  } catch (err) {
    console.error("[QUERY]:", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
};
