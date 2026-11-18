import { NextResponse } from "next/server";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { loadCoaAlignment } from "../../../lib/glCoaAlign";
import { requireGlRead, withGlAlign } from "../../../lib/glScope";
import { parseExportFormat, respondTableExport } from "../../../lib/export";
import { parseStatementKind, statementExportColumns, statementExportRows } from "../../../lib/glStatement";
import { loadBuiltStatement } from "../../../lib/glStatementLoad";
import { buildStatementPdf } from "../../../lib/glStatementPdf";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateGlStatement } from "../../../lib/whatIf/restate";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const kind = parseStatementKind(new URL(request.url).searchParams.get("kind"));
    const built = await loadBuiltStatement({
      request: request,
      load: scoped.load,
      tenantId: scoped.load.primaryId,
      kind: kind,
    });
    const aligned = await loadCoaAlignment(scoped.scope, built.asOf && built.asOf.year);
    const formatRaw = String(new URL(request.url).searchParams.get("format") || "").toLowerCase();
    if (formatRaw === "pdf") {
      const pdf = buildStatementPdf(built, {
        tenantName: scoped.tenant && scoped.tenant.tenantName,
        companyTag: scoped.load.primaryTag,
      });
      const filename = (kind === "bs" ? "balance-sheet" : "profit-and-loss") + "-" + built.asOf.year + ".pdf";
      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="' + filename + '"',
        },
      });
    }
    const format = parseExportFormat(request);
    if (format) {
      return respondTableExport({
        request: request,
        tenant: scoped.tenant,
        format: format,
        action: AUDIT_ACTIONS.EXPORT_GL_STATEMENT,
        entityId: kind,
        filenameBase: kind === "bs" ? "balance-sheet" : "profit-and-loss",
        sheetName: built.title,
        columns: statementExportColumns(built),
        rows: statementExportRows(built),
        note: built.asOf.label + " · " + built.scope.label + " · " + built.recon.label,
      });
    }
    const scales = await loadWhatIfScales(request);
    const payload = withGlAlign(
      Object.assign({}, built, { isMaster: !!(scoped.tenant && scoped.tenant.isMaster) }),
      aligned.aligned
    );
    return NextResponse.json(scales ? restateGlStatement(payload, scales.scenario) : payload);
  } catch (err: any) {
    return internalErrorResponse(err, "gl/statements");
  }
}
