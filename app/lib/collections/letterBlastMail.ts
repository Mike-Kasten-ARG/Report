/**
 * Compose + send one collection letter email per customer.
 * Reuses print-pack PDF (letter type master + letterhead + per-customer logos)
 * and the Resend helper used by Morning Brief / Ask Mike schedules / reports.
 */

import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../audit";
import { tenantUiLabel } from "../auth/tenantFilter";
import { mailerConfigured, sendBriefEmail } from "../briefing/mailer";
import { loadLetterPdfLogos } from "./customerLogos";
import {
  CUSTOMER_EMAIL_XREF_LOADED,
  CUSTOMER_EMAIL_XREF_PATH,
  loadCustomerEmailXref,
  resolveCustomerEmail,
  type CustomerEmailResolution,
  type CustomerEmailXrefLoad,
} from "./customerEmailXref";
import { saveLetterAssignment } from "./letterAssign";
import {
  BLAST_CUSTOMER_MAX,
  applyCustomerHints,
  blastInvoiceFromLoaded,
  composeLetterBlastMail,
  groupLoadedInvoicesForBlast,
  isolateLoadedInvoices,
  letterBlastPdfFilename,
  overrideForCustomer,
  packHasForeignInvoice,
  type BlastCustomerPack,
  type BlastSkipReason,
  type LetterBlastParse,
  type LetterBlastResult,
  type LetterBlastRow,
  type LetterBlastRowStatus,
} from "./letterBlast";
import { loadLetterheadPdfAssets } from "./letterhead";
import { buildCollectionLetterPdf } from "./letterPdf";
import type { LetterInvoice } from "./loadLetterInvoices";
import { printPackTemplate, type CollectionLetterMaster, type CollectionLetterType } from "./letterTypes";

export type { LetterBlastResult, LetterBlastRow, LetterBlastRowStatus } from "./letterBlast";

function skipReasonForEmail(resolution: CustomerEmailResolution, customerId: string): BlastSkipReason | null {
  if (!customerId) return "unknown_customer";
  if (resolution.status === "found" && resolution.email) return null;
  if (resolution.status === "missing") return "missing_email";
  return "xref_not_loaded";
}

function rowFromPack(opts: {
  pack: BlastCustomerPack;
  resolution: CustomerEmailResolution;
  status: LetterBlastRowStatus;
  skipReason?: BlastSkipReason | null;
  error?: string | null;
  assignmentId?: string | null;
  subject?: string | null;
  filename?: string | null;
}): LetterBlastRow {
  return {
    customerId: opts.pack.customerId,
    customerName: opts.pack.customerName,
    invoiceIds: opts.pack.invoiceIds.slice(),
    invoiceCount: opts.pack.invoiceIds.length,
    email: opts.resolution.email,
    emailStatus: opts.resolution.status,
    emailSource: opts.resolution.source,
    emailLabel: opts.resolution.label,
    emailPath: opts.resolution.path,
    status: opts.status,
    skipReason: opts.skipReason || null,
    error: opts.error || null,
    assignmentId: opts.assignmentId || null,
    subject: opts.subject || null,
    filename: opts.filename || null,
  };
}

export function summarizeLetterBlast(opts: {
  preview: boolean;
  letterType: CollectionLetterType;
  xref: CustomerEmailXrefLoad;
  rows: LetterBlastRow[];
}): LetterBlastResult {
  let sent = 0;
  let skipped = 0;
  let errors = 0;
  let wouldSend = 0;
  let invoiceCount = 0;
  for (let i = 0; i < opts.rows.length; i++) {
    const row = opts.rows[i];
    invoiceCount += row.invoiceCount;
    if (row.status === "sent") sent += 1;
    else if (row.status === "error") errors += 1;
    else if (row.status === "skipped") skipped += 1;
    if (row.email && row.emailStatus === "found") wouldSend += 1;
  }
  return {
    ok: errors === 0,
    preview: opts.preview,
    xrefLoaded: !!(opts.xref && opts.xref.loaded) || CUSTOMER_EMAIL_XREF_LOADED,
    emailPath: CUSTOMER_EMAIL_XREF_PATH,
    letterType: {
      id: opts.letterType.id,
      key: opts.letterType.key,
      name: opts.letterType.name,
    },
    customerCount: opts.rows.length,
    invoiceCount: invoiceCount,
    sent: sent,
    skipped: skipped,
    errors: errors,
    wouldSend: wouldSend,
    rows: opts.rows,
  };
}

export async function previewOrSendLetterBlast(opts: {
  request: Request;
  parsed: LetterBlastParse;
  invoices: LetterInvoice[];
  master: CollectionLetterMaster | null;
  tenantId: string;
  companyTag: string;
  tenantName: string;
  username: string;
  userId: string;
}): Promise<LetterBlastResult> {
  const template = printPackTemplate(opts.parsed.letterType, opts.master);
  const invoices = applyCustomerHints(opts.invoices, opts.parsed.hints);
  const packs = groupLoadedInvoicesForBlast(invoices);
  const capped = packs.slice(0, BLAST_CUSTOMER_MAX);
  const customerIds: string[] = [];
  for (let i = 0; i < capped.length; i++) customerIds.push(capped[i].customerId);
  const xref = await loadCustomerEmailXref({
    tenantId: opts.tenantId,
    customerIds: customerIds,
  }).catch(function () {
    return { loaded: false, emails: {} };
  });
  const asOf = new Date().toISOString().slice(0, 10);
  const rows: LetterBlastRow[] = [];

  let letterhead = { senderName: "", logo: null as Awaited<ReturnType<typeof loadLetterheadPdfAssets>>["logo"] };
  if (!opts.parsed.preview) {
    letterhead = await loadLetterheadPdfAssets({ tenantId: opts.tenantId }).catch(function () {
      return { senderName: "", logo: null };
    });
  }

  for (let i = 0; i < packs.length; i++) {
    if (i >= BLAST_CUSTOMER_MAX) {
      const resolution = resolveCustomerEmail({
        customerId: packs[i].customerId,
        xref: xref,
        overrideEmail: overrideForCustomer(opts.parsed.overrides, packs[i].customerId),
      });
      rows.push(
        rowFromPack({
          pack: packs[i],
          resolution: resolution,
          status: "skipped",
          skipReason: "customer_cap",
          error: "Blast is capped at " + BLAST_CUSTOMER_MAX + " customers.",
        })
      );
      continue;
    }

    const pack = capped[i];
    const isolatedLoaded = isolateLoadedInvoices(invoices, pack.customerId);
    const isolatedPack: BlastCustomerPack = {
      customerId: pack.customerId,
      customerName: pack.customerName,
      invoiceIds: [],
      invoices: [],
    };
    for (let j = 0; j < isolatedLoaded.length; j++) {
      const invoice = blastInvoiceFromLoaded(isolatedLoaded[j]);
      isolatedPack.invoices.push(invoice);
      isolatedPack.invoiceIds.push(invoice.invoiceId);
    }

    const resolution = resolveCustomerEmail({
      customerId: isolatedPack.customerId,
      xref: xref,
      overrideEmail: overrideForCustomer(opts.parsed.overrides, isolatedPack.customerId),
    });

    if (!isolatedPack.invoiceIds.length) {
      rows.push(
        rowFromPack({
          pack: isolatedPack.customerId ? isolatedPack : pack,
          resolution: resolution,
          status: opts.parsed.preview ? "preview" : "skipped",
          skipReason: "no_invoices",
        })
      );
      continue;
    }

    if (packHasForeignInvoice(isolatedPack)) {
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: "error",
          error: "Isolation check failed — customer pack contained a foreign invoice.",
        })
      );
      continue;
    }

    const composed = composeLetterBlastMail({
      letterType: opts.parsed.letterType,
      pack: isolatedPack,
      asOf: asOf,
      senderName: letterhead.senderName || opts.tenantName,
      subjectTemplate: template.subject,
    });
    const filename = letterBlastPdfFilename({
      key: opts.parsed.letterType.key,
      customerId: isolatedPack.customerId,
      asOf: asOf,
    });

    if (opts.parsed.preview) {
      const skip = skipReasonForEmail(resolution, isolatedPack.customerId);
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: "preview",
          skipReason: skip,
          subject: composed.subject,
          filename: filename,
        })
      );
      continue;
    }

    const skip = skipReasonForEmail(resolution, isolatedPack.customerId);
    if (skip || !resolution.email) {
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: "skipped",
          skipReason: skip || "xref_not_loaded",
          subject: composed.subject,
          filename: filename,
        })
      );
      continue;
    }

    if (!mailerConfigured()) {
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: "skipped",
          skipReason: "mailer_unconfigured",
          error: "RESEND_API_KEY is not set",
          subject: composed.subject,
          filename: filename,
        })
      );
      continue;
    }

    try {
      const logos = await loadLetterPdfLogos({
        tenantId: opts.tenantId,
        customerIds: [isolatedPack.customerId],
      }).catch(function () {
        return {};
      });
      const pdf = buildCollectionLetterPdf({
        type: opts.parsed.letterType,
        template: template,
        invoices: isolatedLoaded,
        asOf: asOf,
        tenantName: opts.tenantName,
        senderName: letterhead.senderName,
        letterhead: letterhead.logo,
        logos: logos,
      });
      await sendBriefEmail({
        to: [resolution.email],
        subject: composed.subject,
        html: composed.html,
        text: composed.text,
        attachments: [
          {
            filename: filename,
            content: pdf,
            contentType: "application/pdf",
          },
        ],
      });
      let assignmentId: string | null = null;
      try {
        const saved = await saveLetterAssignment({
          tenantId: opts.tenantId,
          companyTag: opts.companyTag,
          letterType: opts.parsed.letterType,
          invoiceIds: isolatedPack.invoiceIds,
          customerId: isolatedPack.customerId,
          assignedBy: opts.username || opts.userId,
          assignedByUserId: opts.userId,
          action: "email",
        });
        assignmentId = saved.assignmentId;
        const actor = auditActorFromTenant({
          tenantId: opts.tenantId,
          userId: opts.userId,
          username: opts.username,
        });
        await writeAuditEvent({
          request: opts.request,
          tenantId: actor.tenantId || opts.tenantId,
          actorUserId: actor.actorUserId || opts.userId,
          actorUsername: actor.actorUsername || opts.username,
          action: AUDIT_ACTIONS.COLLECTIONS_LETTER_EMAIL,
          entityType: "collections-letter",
          entityId: saved.assignmentId,
          summary:
            "Emailed " +
            opts.parsed.letterType.name +
            " to " +
            isolatedPack.customerName +
            " (" +
            isolatedPack.invoiceIds.length +
            " invoice" +
            (isolatedPack.invoiceIds.length === 1 ? "" : "s") +
            ")",
          after: {
            assignmentId: saved.assignmentId,
            action: "email",
            letterTypeId: opts.parsed.letterType.id,
            key: opts.parsed.letterType.key,
            customerId: isolatedPack.customerId,
            invoiceIds: isolatedPack.invoiceIds,
            invoiceCount: isolatedPack.invoiceIds.length,
            email: resolution.email,
            emailSource: resolution.source,
            filename: filename,
            recipients: [resolution.email],
          },
        });
      } catch {
        // Send still counts if durable assign/audit is unavailable.
      }
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: "sent",
          assignmentId: assignmentId,
          subject: composed.subject,
          filename: filename,
        })
      );
    } catch (e: any) {
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: "error",
          error: e && e.message ? String(e.message) : "Send failed",
          subject: composed.subject,
          filename: filename,
        })
      );
    }
  }

  return summarizeLetterBlast({
    preview: opts.parsed.preview,
    letterType: opts.parsed.letterType,
    xref: xref,
    rows: rows,
  });
}

export function tenantLabelForBlast(tenant: { tenantName?: string | null; tenantCompanyTag?: string | null }) {
  return tenantUiLabel({
    name: tenant.tenantName,
    companyTag: tenant.tenantCompanyTag,
  });
}
