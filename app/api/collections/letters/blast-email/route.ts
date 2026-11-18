import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { isLetterBlastParseError, parseLetterBlastBody } from "../../../../lib/collections/letterBlast";
import { previewOrSendLetterBlast, tenantLabelForBlast } from "../../../../lib/collections/letterBlastMail";
import { loadLetterInvoices } from "../../../../lib/collections/loadLetterInvoices";
import { findLetterMaster } from "../../../../lib/collections/letterTypes";
import { listLetterTypeMasters } from "../../../../lib/collections/letterTypeStore";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/collections/letters/blast-email
 *   { letterTypeId|key, invoiceIds, overrides?: { [customerId]: email }, preview?: true }
 *
 * One email per customer. Server regroups invoices from open AR — client grouping
 * is a hint only. Top-level to/recipients are ignored.
 */
export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const catalog = await listLetterTypeMasters({ activeOnly: true, seedFallback: false });
    const parsed = parseLetterBlastBody(body, catalog);
    if (isLetterBlastParseError(parsed)) {
      return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    }
    const invoices = await loadLetterInvoices({
      companyTag: scoped.companyTag,
      invoiceIds: parsed.invoiceIds,
    });
    const result = await previewOrSendLetterBlast({
      request: request,
      parsed: parsed,
      invoices: invoices,
      master: findLetterMaster(catalog, parsed.letterType),
      tenantId: scoped.tenant.tenantId,
      companyTag: scoped.companyTag,
      tenantName: tenantLabelForBlast(scoped.tenant),
      username: scoped.username || scoped.userId,
      userId: scoped.userId,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Blast email failed";
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ ok: false, error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ ok: false, error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letters/blast-email');
  }
}
