import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AR_RESEND_CONFIRM_ERROR,
  arErrorMessage,
  arInvoicePdfUrl,
  arRequestFailedMessage,
  canSendArInvoice,
  catchArError,
  formatArHttpError,
  isArResendConfirmError,
  loadArSummary,
  McubedArApiError,
  previewArRun,
  runArDueInvoices,
  sendArInvoice,
} from "./client";
import { arInvoicePdfHref, arInvoiceSendPath, arRunPath } from "./routes";
import { isArHeldSendResult } from "./emailCopy";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("API {error} strings surface to the UI", function () {
  assert.equal(
    arErrorMessage({ error: "Duplicate external invoice number for this customer" }),
    "Duplicate external invoice number for this customer"
  );
  assert.equal(arErrorMessage({ error: "  " }, "fallback"), "fallback");
  assert.equal(arErrorMessage(null, "Request failed"), "Request failed");
  assert.equal(arErrorMessage("nope", "Request failed"), "Request failed");
});

test("formatArHttpError maps 404 / 409 / 500 from {error} statuses", function () {
  const notFound = formatArHttpError(new McubedArApiError("Invoice not found", 404));
  assert.equal(notFound.title, "Not found");
  assert.equal(notFound.message, "Not found");
  assert.equal(catchArError(new McubedArApiError("Template not found", 404), "Failed"), "Not found");

  const conflict = formatArHttpError(new McubedArApiError("Invoice is not open", 409), "Could not mark paid");
  assert.equal(conflict.message, "Invoice is not open");
  assert.equal(
    catchArError(new McubedArApiError("Unpay the invoice before voiding", 409), "Could not void"),
    "Unpay the invoice before voiding"
  );
  assert.equal(
    catchArError(new McubedArApiError("Cannot change start date, cycle, or anchor day after invoices exist", 409), "Could not update template"),
    "Cannot change start date, cycle, or anchor day after invoices exist"
  );

  const boom = formatArHttpError(new McubedArApiError("relation does not exist", 500), "Failed to load bank");
  assert.equal(boom.title, "Something went wrong");
  assert.equal(boom.message, "relation does not exist");
  assert.equal(catchArError(new McubedArApiError("db down", 500), "Failed"), "Something went wrong. db down");
  assert.equal(catchArError(new McubedArApiError("network", 0), "Failed"), "Something went wrong. network");
});

test("non-JSON 500/504 bodies do not leak into the UI", async function () {
  assert.equal(arRequestFailedMessage(500), "Request failed (500)");
  assert.equal(arRequestFailedMessage(504), "Request failed (504)");
  assert.equal(arRequestFailedMessage(), "Request failed");
  const orig = globalThis.fetch;
  const html =
    "<html>Error: NeonDbError: relation \"mcubed_ar_ledger\" does not exist at Object.query (/var/task/node_modules/@neondatabase/serverless/index.js:12345)</html>";
  globalThis.fetch = async function () {
    return new Response(html, { status: 500, headers: { "Content-Type": "text/html" } });
  } as typeof fetch;
  try {
    await assert.rejects(
      function () {
        return loadArSummary();
      },
      function (err: unknown) {
        assert.equal(err instanceof McubedArApiError, true);
        const api = err as McubedArApiError;
        assert.equal(api.status, 500);
        assert.equal(api.message, "Request failed (500)");
        assert.doesNotMatch(api.message, /NeonDbError|mcubed_ar_ledger|Object\.query|<html>/);
        const formatted = formatArHttpError(api, "Failed to load bank");
        assert.equal(formatted.title, "Something went wrong");
        assert.equal(formatted.message, "Request failed (500)");
        return true;
      }
    );
  } finally {
    globalThis.fetch = orig;
  }

  globalThis.fetch = async function () {
    return new Response("Gateway Timeout", { status: 504, headers: { "Content-Type": "text/plain" } });
  } as typeof fetch;
  try {
    await assert.rejects(
      function () {
        return loadArSummary();
      },
      function (err: unknown) {
        const api = err as McubedArApiError;
        assert.equal(api.status, 504);
        assert.equal(api.message, "Request failed (504)");
        return true;
      }
    );
  } finally {
    globalThis.fetch = orig;
  }

  globalThis.fetch = async function () {
    return new Response(JSON.stringify({ error: "Duplicate external invoice number for this customer" }), {
      status: 409,
      headers: { "Content-Type": "application/json" },
    });
  } as typeof fetch;
  try {
    await assert.rejects(
      function () {
        return sendArInvoice("11111111-1111-4111-8111-111111111111");
      },
      function (err: unknown) {
        const api = err as McubedArApiError;
        assert.equal(api.status, 409);
        assert.equal(api.message, "Duplicate external invoice number for this customer");
        return true;
      }
    );
  } finally {
    globalThis.fetch = orig;
  }
});

test("AR admin UI has no sample-data stub after rebasing onto PR A", function () {
  const client = readFileSync(join(root, "app/lib/mcubedAr/client.ts"), "utf8");
  const workspace = readFileSync(join(root, "app/components/admin/McubedArWorkspace.tsx"), "utf8");
  assert.doesNotMatch(client, /uiStub/);
  assert.doesNotMatch(client, /sample-data|sample data/i);
  assert.doesNotMatch(workspace, /sample data/i);
  assert.doesNotMatch(workspace, /mode === ["']stub["']/);
});

test("send / pdf / run paths match PR B (#396) cookie-gated routes", async function () {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(arInvoicePdfHref(id), "/api/admin/ar/invoices/" + id + "/pdf");
  assert.equal(arInvoicePdfUrl(id), "/api/admin/ar/invoices/" + id + "/pdf");
  assert.equal(arInvoiceSendPath(id), "/api/admin/ar/invoices/" + id + "/send");
  assert.equal(arRunPath(), "/api/admin/ar/run");
  assert.equal(arRunPath(true), "/api/admin/ar/run?dryRun=1");

  const calls: { url: string; method: string; body: string | null }[] = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    calls.push({
      url: String(input),
      method: String((init && init.method) || "GET"),
      body: init && typeof init.body === "string" ? init.body : null,
    });
    const held = {
      email: {
        status: "held",
        deliveryStatus: null,
        resendId: null,
        toEmail: "mike@nipseytech.com",
        sentAt: null,
        error: "Held: needs CPO approval",
        sendGate: "allowed",
      },
    };
    const preview = { today: "2026-11-10", wouldCreate: [], wouldSend: [], held: [] };
    const live = { today: "2026-11-10", created: 0, sent: 0, held: 0, deliveryRefreshed: 0 };
    const url = String(input);
    const payload = url.indexOf("/send") >= 0 ? held : url.indexOf("dryRun") >= 0 ? preview : live;
    return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
  } as typeof fetch;
  try {
    const sent = await sendArInvoice(id);
    assert.equal(sent.email.status, "held");
    assert.equal(isArHeldSendResult(sent.email), true);
    assert.equal(sent.email.error, "Held: needs CPO approval");
    const preview = await previewArRun();
    assert.equal(preview.today, "2026-11-10");
    const live = await runArDueInvoices();
    assert.equal(live.created, 0);
  } finally {
    globalThis.fetch = orig;
  }
  assert.equal(calls[0].url, "/api/admin/ar/invoices/" + id + "/send");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].body, JSON.stringify({ confirm: true }));
  assert.equal(calls[1].url, "/api/admin/ar/run?dryRun=1");
  assert.equal(calls[2].url, "/api/admin/ar/run");
});

test("sendArInvoice posts {confirm:true} so a failed invoice row can resend", async function () {
  const id = "22222222-2222-4222-8222-222222222222";
  const calls: { body: string | null; status: number }[] = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    const raw = init && typeof init.body === "string" ? init.body : null;
    const parsed = raw ? (JSON.parse(raw) as { confirm?: unknown }) : {};
    const confirm = parsed.confirm === true;
    calls.push({ body: raw, status: confirm ? 200 : 409 });
    if (!confirm) {
      return new Response(JSON.stringify({ error: AR_RESEND_CONFIRM_ERROR, email: { status: "failed" } }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        email: { status: "sent", deliveryStatus: null, resendId: "re_1", toEmail: "mike@nipseytech.com", sentAt: "2026-11-10T16:00:00.000Z" },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } as typeof fetch;
  try {
    await assert.rejects(
      function () {
        return sendArInvoice(id, { confirm: false });
      },
      function (err: unknown) {
        assert.equal(isArResendConfirmError(err), true);
        assert.equal(catchArError(err, "Could not send email"), AR_RESEND_CONFIRM_ERROR);
        return true;
      }
    );
    const resent = await sendArInvoice(id, { confirm: true });
    assert.equal(resent.email.status, "sent");
  } finally {
    globalThis.fetch = orig;
  }
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body, JSON.stringify({ confirm: false }));
  assert.equal(calls[0].status, 409);
  assert.equal(calls[1].body, JSON.stringify({ confirm: true }));
  assert.equal(calls[1].status, 200);
});

test("Invoices tab offers Send only for open invoices and Templates tab calls /run", function () {
  const invoices = readFileSync(join(root, "app/components/admin/McubedArInvoicesTab.tsx"), "utf8");
  const templates = readFileSync(join(root, "app/components/admin/McubedArTemplatesTab.tsx"), "utf8");
  assert.match(invoices, /canSendArInvoice\(row\)/);
  assert.match(invoices, /Send email/);
  assert.doesNotMatch(invoices, /row\.status !== "void"/);
  assert.match(invoices, /sendTarget && canSendArInvoice\(sendTarget\)/);
  assert.match(invoices, /arInvoicePdfUrl/);
  assert.match(invoices, /confirm:\s*true/);
  assert.match(invoices, /isArResendConfirmError/);
  assert.match(invoices, /Manual invoices never email/);
  assert.match(invoices, /Email this invoice to/);
  assert.match(invoices, /arOffListSendCopy/);
  assert.match(invoices, /arSendModalAfterSend\(result\.email/);
  assert.match(invoices, /if \(after\.stayOpen\)/);
  assert.match(invoices, /setSendHeldMessage\(after\.heldMessage\)/);
  assert.match(invoices, /hideHeaderClose=\{!!sendHeldMessage\}/);
  assert.match(invoices, /isArRecipientOffList/);
  assert.doesNotMatch(invoices, /Recipients off the send allowlist stay/);
  assert.doesNotMatch(invoices, /allowlist-gated/);
  assert.doesNotMatch(invoices, /Held · CPO/);
  assert.doesNotMatch(invoices, /POST \/api\/admin\/ar/);
  assert.match(templates, /previewArRun/);
  assert.match(templates, /runArDueInvoices/);
  assert.match(templates, /Preview run/);
  assert.doesNotMatch(templates, /POST \/api\/admin\/ar/);
  assert.doesNotMatch(templates, /dryRun=1/);
});

test("AR tabs: disabled buttons, Void contrast, invoice nowrap, held send-gate", function () {
  const fields = readFileSync(join(root, "app/components/admin/McubedArFields.tsx"), "utf8");
  const invoices = readFileSync(join(root, "app/components/admin/McubedArInvoicesTab.tsx"), "utf8");
  const payables = readFileSync(join(root, "app/components/admin/McubedArPayablesTab.tsx"), "utf8");
  const templates = readFileSync(join(root, "app/components/admin/McubedArTemplatesTab.tsx"), "utf8");
  const modal = readFileSync(join(root, "app/components/admin/McubedArModal.tsx"), "utf8");
  assert.match(fields, /disabled:cursor-not-allowed disabled:opacity-50/);
  assert.match(fields, /arRowBtnClass/);
  assert.match(fields, /text-alert-critical/);
  assert.match(fields, /arHeldTitle/);
  assert.match(fields, /arSentDeliveryLabel/);
  assert.match(fields, /break-all/);
  assert.doesNotMatch(fields, /Held · CPO/);
  assert.doesNotMatch(fields, /needs CPO approval/);
  assert.match(fields, /whitespace-nowrap/);
  assert.match(fields, /table-fixed/);
  assert.match(fields, /fit \? "px-2\.5 py-2 overflow-hidden"/);
  assert.doesNotMatch(fields, /bg-m-card px-2 py-0\.5 text-xs font-medium text-m-text-muted/);
  assert.match(invoices, /arRowBtnClass/);
  assert.match(invoices, /whitespace-nowrap font-medium text-m-text/);
  assert.match(invoices, /flex flex-col items-start gap-1 xl:flex-row xl:flex-nowrap xl:items-center/);
  assert.match(invoices, /\bfit\b/);
  assert.match(invoices, /ArTruncate/);
  assert.doesNotMatch(invoices, /minWidth="84rem"/);
  assert.doesNotMatch(invoices, /"Period"/);
  assert.match(payables, /arRowBtnClass/);
  assert.match(payables, /ArRetryAction/);
  assert.match(invoices, /ArRetryAction/);
  assert.match(templates, /ArSendGateBadge/);
  assert.doesNotMatch(templates, /allowlist-gated/);
  assert.doesNotMatch(templates, /\bMG\b/);
  assert.doesNotMatch(templates, /only mike@nipseytech\.com is approved/);
  assert.match(templates, /arAutoSendAllowlistLabel\(sendAllowlist\)/);
  const templatesRoute = readFileSync(join(root, "app/api/admin/ar/templates/route.ts"), "utf8");
  assert.match(templatesRoute, /sendAllowlist: parseAllowlist\(process\.env\.MCUBED_AR_SEND_ALLOWLIST\)/);
  const clientSrc = readFileSync(join(root, "app/lib/mcubedAr/client.ts"), "utf8");
  assert.match(clientSrc, /sendAllowlist\?: string\[\]/);
  assert.match(invoices, /xl:w-\[12rem\]/);
  assert.match(invoices, /xl:w-\[16\.5rem\]/);
  assert.match(invoices, /AR_INV_CUSTOMER_COL = "hidden min-w-0 xl:table-cell"/);
  assert.match(invoices, /AR_INV_DATE_COL = "hidden w-\[7\.25rem\] xl:table-cell"/);
  assert.match(invoices, /AR_INV_STATUS_COL = "hidden w-\[4\.5rem\] xl:table-cell"/);
  assert.match(invoices, /label: "Customer", className: AR_INV_CUSTOMER_COL/);
  assert.match(invoices, /label: "Date", className: AR_INV_DATE_COL/);
  assert.match(invoices, /label: "Status", className: AR_INV_STATUS_COL/);
  assert.match(invoices, /ArCell compact className=\{AR_INV_CUSTOMER_COL\}/);
  assert.match(invoices, /ArCell compact className=\{AR_INV_DATE_COL\}/);
  assert.match(invoices, /ArCell compact className=\{AR_INV_STATUS_COL\}/);
  assert.match(invoices, /xl:hidden/);
  assert.match(invoices, /order-first xl:order-none/);
  assert.match(modal, /hideHeaderClose \? null/);
  assert.match(templates, /ArCell compact nowrap/);
  assert.match(templates, /\bfit\b/);
  assert.match(templates, /ArTruncate/);
  assert.match(templates, /ArRetryAction/);
  assert.doesNotMatch(templates, /minWidth="72rem"/);
  const bank = readFileSync(join(root, "app/components/admin/McubedArBankTab.tsx"), "utf8");
  assert.match(bank, /ArRetryAction/);
  assert.match(bank, /error \? null/);
  assert.match(invoices, /error \|\| loading \? null/);
  assert.match(modal, /arBtnClass/);
  assert.match(modal, /arBtnPrimaryClass/);
});

test("manual invoices and rows with no recipient never show Send", function () {
  const clientSrc = readFileSync(join(root, "app/lib/mcubedAr/client.ts"), "utf8");
  assert.match(
    clientSrc,
    /emailStatus === "pending" \|\| emailStatus === "held" \|\| emailStatus === "failed"/
  );
  assert.doesNotMatch(clientSrc, /emailStatus === "sent" \|\| emailStatus === "sending"/);
  const openManual = { status: "open", source: "manual", email: null };
  const openManualEmptyEmail = { status: "open", source: "manual", email: { toEmail: "mike@nipseytech.com" } };
  const openTemplateNoTo = { status: "open", source: "template", email: { toEmail: "" } };
  const openTemplateNullEmail = { status: "open", source: "template", email: null };
  const noLogRow = {
    status: "open",
    source: "template",
    email: { toEmail: "mike@nipseytech.com" },
  };
  const pendingTemplate = {
    status: "open",
    source: "template",
    email: { status: "pending", toEmail: "mike@nipseytech.com" },
  };
  const heldTemplate = {
    status: "open",
    source: "template",
    email: { status: "held", toEmail: "mike@nipseytech.com" },
  };
  const failedTemplate = {
    status: "open",
    source: "template",
    email: { status: "failed", toEmail: "mike@nipseytech.com" },
  };
  const sentTemplate = {
    status: "open",
    source: "template",
    email: { status: "sent", toEmail: "mike@nipseytech.com" },
  };
  const sendingTemplate = {
    status: "open",
    source: "template",
    email: { status: "sending", toEmail: "mike@nipseytech.com" },
  };
  const unknownTemplate = {
    status: "open",
    source: "template",
    email: { status: "queued", toEmail: "mike@nipseytech.com" },
  };
  const paidTemplate = {
    status: "paid",
    source: "template",
    email: { toEmail: "mike@nipseytech.com" },
  };
  const voidTemplate = {
    status: "void",
    source: "template",
    email: { toEmail: "mike@nipseytech.com" },
  };
  assert.equal(canSendArInvoice(openManual), false);
  assert.equal(canSendArInvoice(openManualEmptyEmail), false);
  assert.equal(canSendArInvoice(openTemplateNoTo), false);
  assert.equal(canSendArInvoice(openTemplateNullEmail), false);
  assert.equal(canSendArInvoice(noLogRow), true);
  assert.equal(canSendArInvoice(pendingTemplate), true);
  assert.equal(canSendArInvoice(heldTemplate), true);
  assert.equal(canSendArInvoice(failedTemplate), true);
  assert.equal(canSendArInvoice(sentTemplate), false);
  assert.equal(canSendArInvoice(sendingTemplate), false);
  assert.equal(canSendArInvoice(unknownTemplate), false);
  assert.equal(canSendArInvoice(paidTemplate), false);
  assert.equal(canSendArInvoice(voidTemplate), false);
});
