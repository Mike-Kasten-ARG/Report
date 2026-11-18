/**
 * Compose + record one collection letter email per customer.
 * Live production bulk send is hard-gated. Confirm writes the
 * send ledger (dry-run or mock) and never calls the live mailer.
 */

import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../audit";
import { loggedGenericError } from "../http/publicErrorMessage";
import { newId } from "../askSaved/ids";
import { tenantUiLabel } from "../auth/tenantFilter";
import { formatDate } from "../format/display";
import {
  CUSTOMER_EMAIL_XREF_LOADED,
  CUSTOMER_EMAIL_XREF_PATH,
  loadCustomerEmailXref,
  resolveCustomerEmail,
  type CustomerEmailResolution,
  type CustomerEmailXrefLoad,
} from "./customerEmailXref";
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
import type { LetterInvoice } from "./loadLetterInvoices";
import { printPackTemplate, type CollectionLetterMaster, type CollectionLetterType } from "./letterTypes";
import { findDuplicateLetterSends, saveLetterSend } from "./letterSendLedger";
import {
  LIVE_COLLECTIONS_BULK_SEND_ENABLED,
  assertLiveBulkSendBlocked,
  decideLetterSendDisposition,
  dispatchMockLetterSend,
  resolveLetterSendMode,
  type LetterSendDisposition,
  type LetterSendMode,
} from "./letterSendSafeguards";

export type { LetterBlastResult, LetterBlastRow, LetterBlastRowStatus } from "./letterBlast";

function skipReasonForEmail(resolution: CustomerEmailResolution, customerId: string): BlastSkipReason | null {
  if (!customerId) return "unknown_customer";
  if (resolution.status === "invalid") return "invalid_email";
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
  sendId?: string | null;
  subject?: string | null;
  filename?: string | null;
  messageText?: string | null;
  messageHtml?: string | null;
  disposition?: LetterSendDisposition | null;
  duplicateOf?: string | null;
  sendMode?: LetterSendMode | null;
  provider?: string | null;
  providerMessageId?: string | null;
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
    sendId: opts.sendId || null,
    subject: opts.subject || null,
    filename: opts.filename || null,
    messageText: opts.messageText || null,
    messageHtml: opts.messageHtml || null,
    wouldSendTo: opts.resolution.email,
    disposition: opts.disposition || null,
    duplicateOf: opts.duplicateOf || null,
    sendMode: opts.sendMode || null,
    provider: opts.provider || null,
    providerMessageId: opts.providerMessageId || null,
  };
}

export function summarizeLetterBlast(opts: {
  preview: boolean;
  letterType: CollectionLetterType;
  xref: CustomerEmailXrefLoad;
  rows: LetterBlastRow[];
  sendMode?: LetterSendMode;
}): LetterBlastResult {
  let sent = 0;
  let skipped = 0;
  let errors = 0;
  let blocked = 0;
  let mocked = 0;
  let dryRun = 0;
  let bounced = 0;
  let alreadySent = 0;
  let wouldSend = 0;
  let invoiceCount = 0;
  for (let i = 0; i < opts.rows.length; i++) {
    const row = opts.rows[i];
    invoiceCount += row.invoiceCount;
    if (row.status === "sent" || row.status === "mocked" || row.status === "dry_run") sent += 1;
    else if (row.status === "error") errors += 1;
    else if (row.status === "blocked") blocked += 1;
    else if (row.status === "bounced") bounced += 1;
    else if (row.status === "skipped") skipped += 1;
    if (row.status === "mocked") mocked += 1;
    if (row.status === "dry_run") dryRun += 1;
    if (row.skipReason === "already_sent") alreadySent += 1;
    if (row.disposition === "would_send" || (row.email && row.emailStatus === "found" && row.disposition !== "skip")) {
      wouldSend += 1;
    }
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
    blocked: blocked,
    mocked: mocked,
    dryRun: dryRun,
    bounced: bounced,
    alreadySent: alreadySent,
    wouldSend: wouldSend,
    sendMode: opts.sendMode || resolveLetterSendMode(),
    liveSendEnabled: LIVE_COLLECTIONS_BULK_SEND_ENABLED,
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
  assertLiveBulkSendBlocked();
  const sendMode = resolveLetterSendMode();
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
  const letterhead = await loadLetterheadPdfAssets({ tenantId: opts.tenantId }).catch(function () {
    return { senderName: "", logo: null };
  });

  let duplicates: Record<string, { id: string; when: string; recipient: string | null; status: string }> = {};
  try {
    duplicates = await findDuplicateLetterSends({
      tenantId: opts.tenantId,
      letterTypeId: opts.parsed.letterType.id,
      packs: capped,
    });
  } catch {
    duplicates = {};
  }

  for (let i = 0; i < packs.length; i++) {
    if (i >= BLAST_CUSTOMER_MAX) {
      const resolution = resolveCustomerEmail({
        customerId: packs[i].customerId,
        xref: xref,
        overrideEmail: overrideForCustomer(opts.parsed.overrides, packs[i].customerId),
        invalidOverride: overrideForCustomer(opts.parsed.invalidOverrides, packs[i].customerId),
      });
      rows.push(
        rowFromPack({
          pack: packs[i],
          resolution: resolution,
          status: "skipped",
          skipReason: "customer_cap",
          error: "Blast is capped at " + BLAST_CUSTOMER_MAX + " customers.",
          disposition: "skip",
          sendMode: sendMode,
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
      invalidOverride: overrideForCustomer(opts.parsed.invalidOverrides, isolatedPack.customerId),
    });

    const composed = isolatedPack.invoiceIds.length
      ? composeLetterBlastMail({
          letterType: opts.parsed.letterType,
          pack: isolatedPack,
          asOf: asOf,
          senderName: letterhead.senderName || opts.tenantName,
          subjectTemplate: template.subject,
        })
      : { subject: "", html: "", text: "" };
    const filename = letterBlastPdfFilename({
      key: opts.parsed.letterType.key,
      customerId: isolatedPack.customerId,
      asOf: asOf,
    });

    if (!isolatedPack.invoiceIds.length) {
      rows.push(
        rowFromPack({
          pack: isolatedPack.customerId ? isolatedPack : pack,
          resolution: resolution,
          status: opts.parsed.preview ? "preview" : "skipped",
          skipReason: "no_invoices",
          disposition: "skip",
          sendMode: sendMode,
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
          subject: composed.subject,
          filename: filename,
          messageText: composed.text,
          messageHtml: composed.html,
          disposition: "block",
          sendMode: sendMode,
        })
      );
      continue;
    }

    const duplicate = duplicates[isolatedPack.customerId.toLowerCase()] || null;
    const decision = decideLetterSendDisposition({
      customerId: isolatedPack.customerId,
      invoiceIds: isolatedPack.invoiceIds,
      resolution: resolution,
      duplicate: duplicate,
      liveEnabled: LIVE_COLLECTIONS_BULK_SEND_ENABLED,
    });

    if (opts.parsed.preview) {
      const skip = decision.skipReason || skipReasonForEmail(resolution, isolatedPack.customerId);
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: "preview",
          skipReason: skip,
          subject: composed.subject,
          filename: filename,
          messageText: composed.text,
          messageHtml: composed.html,
          disposition: decision.disposition,
          duplicateOf: decision.duplicateOf,
          sendMode: sendMode,
          error: duplicate ? "Already recorded " + formatDate(duplicate.when) : null,
        })
      );
      continue;
    }

    if (decision.disposition !== "would_send" || !resolution.email) {
      const persistStatus = decision.disposition === "block" ? "blocked" : "skipped";
      let sendId: string | null = null;
      try {
        const saved = await saveLetterSend({
          tenantId: opts.tenantId,
          companyTag: opts.companyTag,
          letterType: opts.parsed.letterType,
          customerId: isolatedPack.customerId,
          customerName: isolatedPack.customerName,
          invoiceIds: isolatedPack.invoiceIds,
          recipientEmail: resolution.email,
          emailStatus: resolution.status,
          emailSource: resolution.source,
          subject: composed.subject,
          filename: filename,
          messageText: composed.text,
          sendMode: sendMode,
          status: persistStatus,
          skipReason: decision.skipReason,
          error: decision.skipReason === "already_sent" && duplicate ? "Duplicate of " + duplicate.id : null,
          provider: "none",
          duplicateOf: decision.duplicateOf,
          createdBy: opts.username || opts.userId,
          createdByUserId: opts.userId,
        });
        sendId = saved.sendId;
      } catch (e: any) {
        rows.push(
          rowFromPack({
            pack: isolatedPack,
            resolution: resolution,
            status: persistStatus,
            skipReason: decision.skipReason,
            error: loggedGenericError(e, "Could not record skip", "collections/letters/blast-email"),
            subject: composed.subject,
            filename: filename,
            messageText: composed.text,
            messageHtml: composed.html,
            disposition: decision.disposition,
            duplicateOf: decision.duplicateOf,
            sendMode: sendMode,
          })
        );
        continue;
      }
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: persistStatus,
          skipReason: decision.skipReason,
          sendId: sendId,
          subject: composed.subject,
          filename: filename,
          messageText: composed.text,
          messageHtml: composed.html,
          disposition: decision.disposition,
          duplicateOf: decision.duplicateOf,
          sendMode: sendMode,
          provider: "none",
        })
      );
      continue;
    }

    try {
      const sendId = newId();
      const dispatched = dispatchMockLetterSend({
        mode: sendMode,
        sendId: sendId,
        to: resolution.email,
      });
      const saved = await saveLetterSend({
        id: sendId,
        tenantId: opts.tenantId,
        companyTag: opts.companyTag,
        letterType: opts.parsed.letterType,
        customerId: isolatedPack.customerId,
        customerName: isolatedPack.customerName,
        invoiceIds: isolatedPack.invoiceIds,
        recipientEmail: resolution.email,
        emailStatus: resolution.status,
        emailSource: resolution.source,
        subject: composed.subject,
        filename: filename,
        messageText: composed.text,
        sendMode: sendMode,
        status: dispatched.status,
        provider: dispatched.provider,
        providerMessageId: dispatched.providerMessageId,
        createdBy: opts.username || opts.userId,
        createdByUserId: opts.userId,
      });
      try {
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
          entityType: "collections-letter-send",
          entityId: saved.sendId,
          summary:
            (dispatched.status === "dry_run" ? "Dry-run " : "Mocked ") +
            opts.parsed.letterType.name +
            " for " +
            isolatedPack.customerName +
            " (" +
            isolatedPack.invoiceIds.length +
            " invoice" +
            (isolatedPack.invoiceIds.length === 1 ? "" : "s") +
            ") — no live email",
          after: {
            sendId: saved.sendId,
            action: "email",
            live: false,
            sendMode: sendMode,
            provider: dispatched.provider,
            providerMessageId: dispatched.providerMessageId,
            letterTypeId: opts.parsed.letterType.id,
            key: opts.parsed.letterType.key,
            customerId: isolatedPack.customerId,
            invoiceIds: isolatedPack.invoiceIds,
            invoiceCount: isolatedPack.invoiceIds.length,
            email: resolution.email,
            emailSource: resolution.source,
            filename: filename,
            recipients: [resolution.email],
            status: dispatched.status,
          },
        });
      } catch {
        // Ledger row still counts if audit is unavailable.
      }
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: dispatched.status,
          sendId: saved.sendId,
          subject: composed.subject,
          filename: filename,
          messageText: composed.text,
          messageHtml: composed.html,
          disposition: "would_send",
          sendMode: sendMode,
          provider: dispatched.provider,
          providerMessageId: dispatched.providerMessageId,
        })
      );
    } catch (e: any) {
      rows.push(
        rowFromPack({
          pack: isolatedPack,
          resolution: resolution,
          status: "error",
          error: loggedGenericError(e, "Send failed", "collections/letters/blast-email"),
          subject: composed.subject,
          filename: filename,
          messageText: composed.text,
          messageHtml: composed.html,
          disposition: "would_send",
          sendMode: sendMode,
        })
      );
    }
  }

  return summarizeLetterBlast({
    preview: opts.parsed.preview,
    letterType: opts.parsed.letterType,
    xref: xref,
    rows: rows,
    sendMode: sendMode,
  });
}

export function tenantLabelForBlast(tenant: { tenantName?: string | null; tenantCompanyTag?: string | null }) {
  return tenantUiLabel({
    name: tenant.tenantName,
    companyTag: tenant.tenantCompanyTag,
  });
}
