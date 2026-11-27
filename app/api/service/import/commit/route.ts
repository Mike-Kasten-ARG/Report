import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../lib/audit";
import { assertContentLength, withServiceWrite, readJsonBody } from "../../../../lib/service/b/api";
import { IMPORT_MAX_BYTES, bytesToCsvText, commitFromCsv, requireEntity } from "../../../../lib/service/importServiceTitan";
import { serviceClientError } from "../../../../lib/service/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function readImportPayload(request: Request): Promise<{
  entity: string;
  filename: string;
  csvText: string;
  mapping: Record<string, string | null | undefined>;
}> {
  assertContentLength(request, IMPORT_MAX_BYTES);
  const contentType = String(request.headers.get("content-type") || "");
  if (contentType.indexOf("multipart/form-data") >= 0) {
    const form = await request.formData();
    const file = form.get("file");
    const entity = String(form.get("entity") || "");
    const mappingRaw = String(form.get("mapping") || "");
    let mapping: Record<string, string | null | undefined> = {};
    if (mappingRaw) {
      try {
        mapping = JSON.parse(mappingRaw);
      } catch {
        mapping = {};
      }
    }
    if (!file || typeof file === "string") throw serviceClientError(400, "File is required");
    const blob = file as File;
    if (blob.size > IMPORT_MAX_BYTES) throw serviceClientError(400, "File is too large");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return {
      entity: entity,
      filename: blob.name || "upload.csv",
      csvText: bytesToCsvText(bytes, blob.name),
      mapping: mapping,
    };
  }
  const body = await readJsonBody(request);
  const csvText = String(body.csvText || body.csv || "");
  if (!csvText) throw serviceClientError(400, "File is required");
  if (Buffer.byteLength(csvText, "utf8") > IMPORT_MAX_BYTES) throw serviceClientError(400, "File is too large");
  if (!body.mapping) throw serviceClientError(400, "Mapping is required");
  return {
    entity: String(body.entity || ""),
    filename: String(body.filename || "upload.csv"),
    csvText: csvText,
    mapping: (body.mapping && typeof body.mapping === "object" ? body.mapping : {}) as Record<string, string | null>,
  };
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/import/commit", async function (auth) {
    const payload = await readImportPayload(request);
    const result = await commitFromCsv({
      tenantId: auth.tenantId,
      createdBy: auth.username,
      entity: requireEntity(payload.entity),
      filename: payload.filename,
      csvText: payload.csvText,
      mapping: payload.mapping,
    });
    await writeAuditEvent({
      request: request,
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorUsername: auth.username,
      action: AUDIT_ACTIONS.SERVICE_IMPORT_COMMIT,
      entityType: "service_import_batch",
      entityId: result.batchId,
      summary: "Imported " + result.entity + " from " + result.filename,
      after: {
        inserted: result.inserted,
        updated: result.updated,
        skipped: result.skipped,
        rowCount: result.rowCount,
      },
    });
    return result;
  });
}
