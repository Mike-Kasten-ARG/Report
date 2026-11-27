import { withServiceRead } from "../../../lib/service/_b_api";
import { IMPORT_ENTITIES, IMPORT_FIELDS, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, listImportBatches } from "../../../lib/service/importServiceTitan";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withServiceRead(request, "service/import", async function (auth) {
    const batches = await listImportBatches(auth.tenantId);
    return {
      batches: batches,
      entities: IMPORT_ENTITIES,
      fields: IMPORT_FIELDS,
      limits: { maxBytes: IMPORT_MAX_BYTES, maxRows: IMPORT_MAX_ROWS },
    };
  });
}
