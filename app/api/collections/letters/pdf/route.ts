import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { saveLetterAssignment } from "../../../../lib/collections/letterAssign";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { loadLetterPdfLogos } from "../../../../lib/collections/customerLogos";
import { loadLetterheadPdfAssets } from "../../../../lib/collections/letterhead";
import { buildCollectionLetterPdf, letterPdfFilename } from "../../../../lib/collections/letterPdf";
import { loadLetterPromiseNotes } from "../../../../lib/collections/letterPdfPromises";
import { loadLetterInvoices } from "../../../../lib/collections/loadLetterInvoices";
import {
  findLetterMaster,
  isLetterSelectionError,
  parseLetterSelection,
  printPackTemplate,
} from "../../../../lib/collections/letterTypes";
import { tenantUiLabel } from "../../../../lib/auth/tenantFilter";
import { applyDemoOverlay, DEMO_COMPANY_NAME } from "../../../../lib/demo/overlay";
import { sessionDemoEnabled } from "../../../../lib/demo/session";
import { listLetterTypeMasters } from "../../../../lib/collections/letterTypeStore";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Coder 2/4: POST { letterTypeId|key, invoiceIds } → application/pdf print pack.
 *  Body text is loaded from live letter type masters (not hardcoded #119 templates).
 */
export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const catalog = await listLetterTypeMasters({ activeOnly: true, seedFallback: false });
    const parsed = parseLetterSelection(body, catalog);
    if (isLetterSelectionError(parsed)) {
      return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    }
    const master = findLetterMaster(catalog, parsed.letterType);
    const template = printPackTemplate(parsed.letterType, master);
    const invoices = await loadLetterInvoices({
      companyTag: scoped.companyTag,
      invoiceIds: parsed.invoiceIds,
      customerId: parsed.customerId,
    });
    const asOf = new Date().toISOString().slice(0, 10);
    const customerIds: string[] = [];
    for (let i = 0; i < invoices.length; i++) {
      if (invoices[i].customerId) customerIds.push(invoices[i].customerId);
    }
    const logos = await loadLetterPdfLogos({
      tenantId: scoped.tenant.tenantId,
      customerIds: customerIds,
    }).catch(function () {
      return {};
    });
    const letterhead = await loadLetterheadPdfAssets({
      tenantId: scoped.tenant.tenantId,
    }).catch(function () {
      return { senderName: "", logo: null };
    });
    const promises = await loadLetterPromiseNotes({
      tenantId: scoped.tenant.tenantId,
      invoiceIds: parsed.invoiceIds,
    }).catch(function () {
      return {};
    });
    const demo = await sessionDemoEnabled();
    const buffer = buildCollectionLetterPdf({
      type: parsed.letterType,
      template: template,
      invoices: demo ? applyDemoOverlay(invoices) : invoices,
      asOf: asOf,
      tenantName: demo
        ? DEMO_COMPANY_NAME
        : tenantUiLabel({
            name: scoped.tenant.tenantName,
            companyTag: scoped.tenant.tenantCompanyTag,
          }),
      senderName: demo ? DEMO_COMPANY_NAME : letterhead.senderName,
      letterhead: letterhead.logo,
      logos: logos,
      promises: promises,
    });
    const filename = letterPdfFilename(parsed.letterType, asOf);
    try {
      const saved = await saveLetterAssignment({
        tenantId: scoped.tenant.tenantId,
        companyTag: scoped.companyTag,
        letterType: parsed.letterType,
        invoiceIds: parsed.invoiceIds,
        customerId: parsed.customerId,
        assignedBy: scoped.username || scoped.userId,
        assignedByUserId: scoped.userId,
        action: "pdf",
      });
      const actor = auditActorFromTenant(scoped.tenant);
      await writeAuditEvent({
        request: request,
        tenantId: actor.tenantId,
        actorUserId: actor.actorUserId,
        actorUsername: actor.actorUsername,
        action: AUDIT_ACTIONS.COLLECTIONS_LETTER_PDF,
        entityType: "collections-letter",
        entityId: saved.assignmentId,
        summary: "Printed " + parsed.letterType.name + " PDF (" + filename + ")",
        after: {
          assignmentId: saved.assignmentId,
          action: saved.action,
          letterTypeId: parsed.letterType.id,
          key: parsed.letterType.key,
          invoiceIds: parsed.invoiceIds,
          invoiceCount: parsed.invoiceIds.length,
          filename: filename,
          assignedBy: scoped.username || scoped.userId,
          templateSource: template.source || "master",
          masterUpdatedAt: master ? master.updatedAt : null,
        },
      });
    } catch {
      // Print pack still returns if durable assign/audit is unavailable.
    }
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "PDF failed";
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letters/pdf');
  }
}
