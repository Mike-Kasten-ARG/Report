import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, afterEach, before, test } from "node:test";
import { setSessionAuthForTests } from "../auth/sessionTenant";
import {
  canAccessMcubedArAdmin,
  createTemplate,
  nextDueRunDate,
  nextInvoiceNumber,
  periodDates,
  requireMcubedArAdmin,
  todayEt,
} from "../mcubedAr";
import { setMcubedArAuthForTests } from "../mcubedAr/guard";
import { setMcubedArSqlForTests, type ArSql } from "../mcubedAr/sql";
import { createMemoryArSql, createMemoryArStore, type MemoryArStore } from "../mcubedAr/testHarness";
import {
  buildInvoiceEmailHtml,
  buildInvoicePdf,
  formatArAmountCents,
  invoiceEmailSubject,
} from "./document";
import { cronAuthorized } from "./cronAuth";
import { autosendEnabled, evaluateSendGates } from "./gates";
import { dryRunPayload, runMcubedAr, sendPendingArEmails } from "./run";
import { captureDeliveryStatus, refreshDeliveryStatuses } from "./delivery";
import { sendClaimedEmail, sendInvoiceExplicit } from "./send";
import { createHarnessStore, createPostgresStore, type ArStore } from "./store";
import {
  AR_EMAIL_PUBLIC_ERROR,
  HELD_CPO_LABEL,
  INVOICE_NOT_OPEN_EMAIL,
  MAX_SEND_ATTEMPTS,
  MCUBED_AR_CONTACT,
  MCUBED_AR_ISSUER,
  MCUBED_AR_TERMS,
  RESEND_CONFIRM_ERROR,
  STUCK_SEND_AGE_MINUTES,
  dbEmailIdempotencyKey,
  isoStamp,
  serializeArEmail,
} from "./types";

const ROOT = process.cwd();
const TEST_TO = "mike@nipseytech.com";

const prevEnv: Record<string, string | undefined> = {};
const ENV_KEYS = [
  "MCUBED_AR_AUTOSEND",
  "MCUBED_AR_SEND_ALLOWLIST",
  "RESEND_API_KEY",
  "RESEND_FROM",
  "CRON_SECRET",
];

before(function () {
  for (let i = 0; i < ENV_KEYS.length; i++) {
    prevEnv[ENV_KEYS[i]] = process.env[ENV_KEYS[i]];
  }
});

afterEach(function () {
  setMcubedArSqlForTests(null);
  setMcubedArAuthForTests(null);
  setSessionAuthForTests(null);
});

after(function () {
  setMcubedArSqlForTests(null);
  for (let i = 0; i < ENV_KEYS.length; i++) {
    const key = ENV_KEYS[i];
    if (prevEnv[key] == null) delete process.env[key];
    else process.env[key] = prevEnv[key];
  }
});

function sendEnv(extra?: Record<string, string>) {
  const env = {
    MCUBED_AR_AUTOSEND: "true",
    MCUBED_AR_SEND_ALLOWLIST: TEST_TO,
    RESEND_API_KEY: "test-resend-key",
    RESEND_FROM: "M Cubed Business Insights <info@mcubedbi.net>",
    ...extra,
  };
  process.env.MCUBED_AR_AUTOSEND = env.MCUBED_AR_AUTOSEND;
  process.env.MCUBED_AR_SEND_ALLOWLIST = env.MCUBED_AR_SEND_ALLOWLIST;
  process.env.RESEND_API_KEY = env.RESEND_API_KEY;
  process.env.RESEND_FROM = env.RESEND_FROM;
  return env;
}

function mockFetch() {
  const calls: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
  const impl = async function (input: string | URL, init?: RequestInit) {
    const url = String(input);
    const method = String((init && init.method) || "GET").toUpperCase();
    const headers: Record<string, string> = {};
    const raw = (init && init.headers) || {};
    if (raw && typeof raw === "object") {
      const entries = raw instanceof Headers ? Array.from(raw.entries()) : Object.entries(raw as Record<string, string>);
      for (let i = 0; i < entries.length; i++) headers[entries[i][0].toLowerCase()] = String(entries[i][1]);
    }
    let body: unknown = null;
    if (init && typeof init.body === "string") body = JSON.parse(init.body);
    calls.push({ url: url, method: method, headers: headers, body: body });
    if (method === "POST" && url === "https://api.resend.com/emails") {
      const payload = body as { to?: string[] };
      if (payload && payload.to) {
        for (let i = 0; i < payload.to.length; i++) {
          assert.equal(payload.to[i], TEST_TO);
        }
      }
      return new Response(JSON.stringify({ id: "re_test_1" }), { status: 200 });
    }
    if (method === "GET" && url.indexOf("https://api.resend.com/emails/") === 0) {
      return new Response(JSON.stringify({ id: "re_test_1", last_event: "delivered" }), { status: 200 });
    }
    throw new Error("unexpected fetch " + method + " " + url);
  };
  return { calls: calls, impl: impl };
}

function oct18Et() {
  return new Date("2026-10-18T12:00:00.000Z");
}

function jan18Et() {
  return new Date("2027-01-18T12:00:00.000Z");
}

async function seedMg(memory: MemoryArStore, partial?: { autoSend?: boolean; active?: boolean }) {
  setMcubedArSqlForTests(createMemoryArSql(memory));
  return createTemplate({
    customerName: "MG",
    cycle: "quarterly",
    amountCents: 240000,
    recipientEmail: TEST_TO,
    startDate: "2026-10-18",
    autoSend: partial && partial.autoSend === false ? false : true,
    createdBy: "master",
  });
}

test("periodDates quarterly from 10/18 and monthly catch-up", function () {
  const q = periodDates({ cycle: "quarterly", startDate: "2026-10-18", anchorDay: 18 }, "2027-04-18");
  assert.deepEqual(
    q.map(function (row) {
      return [row.periodStart, row.periodEnd];
    }),
    [
      ["2026-10-18", "2027-01-17"],
      ["2027-01-18", "2027-04-17"],
      ["2027-04-18", "2027-07-17"],
    ]
  );
  assert.equal(
    nextDueRunDate({ cycle: "quarterly", startDate: "2026-10-18", anchorDay: 18 }, ["2026-10-18"], "2027-01-18"),
    "2027-01-18"
  );
  const monthly = periodDates({ cycle: "monthly", startDate: "2026-01-31", anchorDay: 31 }, "2026-03-31");
  assert.deepEqual(
    monthly.map(function (row) {
      return row.periodStart;
    }),
    ["2026-01-31", "2026-02-28", "2026-03-31"]
  );
});

test("period/catch-up uses America/New_York today", async function () {
  const still17 = new Date("2026-10-18T03:00:00.000Z");
  assert.equal(todayEt(still17), "2026-10-17");
  const earlyMem = createMemoryArStore();
  await seedMg(earlyMem);
  const earlyStore = createHarnessStore(earlyMem);
  const early = await runMcubedAr({
    now: still17,
    store: earlyStore,
    env: sendEnv(),
    fetchImpl: mockFetch().impl,
  });
  assert.equal(early.created.length, 0);

  assert.equal(todayEt(oct18Et()), "2026-10-18");
  const mem = createMemoryArStore();
  await seedMg(mem);
  const later = await runMcubedAr({
    now: oct18Et(),
    store: createHarnessStore(mem),
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  assert.equal(later.created.length, 1);
  assert.equal(later.created[0].periodStart, "2026-10-18");
});

test("acceptance fixture: MG $2,400 quarterly on 2026-10-18 ET", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const fetchMock = mockFetch();
  const result = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(result.today, "2026-10-18");
  assert.equal(result.created.length, 1);
  const invoice = result.created[0];
  assert.equal(invoice.mcbiNumber, "MCBI-000001");
  assert.equal(invoice.invoiceDate, "2026-10-18");
  assert.equal(invoice.periodStart, "2026-10-18");
  assert.equal(invoice.periodEnd, "2027-01-17");
  assert.equal(invoice.amountCents, 240000);
  assert.equal(result.sent.length, 1);
  assert.equal(result.sent[0].to_email, TEST_TO);
  assert.equal(result.sent[0].status, "sent");
  assert.equal(result.sent[0].resend_id, "re_test_1");
  assert.equal(result.sent[0].delivery_status, "delivered");
  assert.ok(result.sent[0].delivery_checked_at);
  const posts = fetchMock.calls.filter(function (row) {
    return row.method === "POST";
  });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].headers["idempotency-key"], "mcubed-ar-" + invoice.id);
  const body = posts[0].body as {
    from: string;
    reply_to: string;
    to: string[];
    subject: string;
    attachments: { content: string; filename: string }[];
  };
  assert.equal(body.from, "M Cubed Business Insights <info@mcubedbi.net>");
  assert.equal(body.reply_to, "info@mcubedbi.net");
  assert.equal(body.subject, "Invoice MCBI-000001 from M Cubed Business Insights");
  assert.ok(body.attachments[0].content.length > 80);
  assert.equal(body.attachments[0].filename, "Invoice-MCBI-000001.pdf");
});

test("second run creates 0 invoices and sends 0 duplicates", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const fetchMock = mockFetch();
  const first = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(first.created.length, 1);
  assert.equal(first.sent.length, 1);
  const second = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(second.created.length, 0);
  assert.equal(second.sent.length, 0);
  assert.equal(
    fetchMock.calls.filter(function (row) {
      return row.method === "POST";
    }).length,
    1
  );
});

test("new template generates only the current period; later run creates the next", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const first = await runMcubedAr({
    now: jan18Et(),
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  assert.equal(first.created.length, 1);
  assert.equal(first.created[0].periodStart, "2027-01-18");
  assert.equal(first.created[0].periodEnd, "2027-04-17");

  const memory2 = createMemoryArStore();
  await seedMg(memory2);
  const store2 = createHarnessStore(memory2);
  const oct = await runMcubedAr({
    now: oct18Et(),
    store: store2,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  assert.equal(oct.created.length, 1);
  assert.equal(oct.created[0].mcbiNumber, "MCBI-000001");
  const jan = await runMcubedAr({
    now: jan18Et(),
    store: store2,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  assert.equal(jan.created.length, 1);
  assert.equal(jan.created[0].mcbiNumber, "MCBI-000002");
  assert.equal(jan.created[0].periodStart, "2027-01-18");
});

test("claim prevents a double send", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const generated = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  const email = await store.findEmailByInvoice(generated.created[0].id);
  assert.ok(email);
  await store.saveEmailLog({ ...email!, status: "pending", error: null, attempts: 0 });
  const first = await store.claimEmailLog(email!.id);
  const second = await store.claimEmailLog(email!.id);
  assert.ok(first);
  assert.equal(first!.status, "sending");
  assert.equal(first!.attempts, 1);
  assert.equal(second, null);
  const fetchMock = mockFetch();
  const explicit = await sendInvoiceExplicit({
    invoiceId: generated.created[0].id,
    store: store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(explicit.ok, false);
  if (!explicit.ok) assert.equal(explicit.status, 409);
  assert.equal(fetchMock.calls.length, 0);
});

test("each send gate holds the email and still creates the invoice", async function () {
  const cases = [
    { extra: { MCUBED_AR_AUTOSEND: "" }, label: "autosend", autoSend: true },
    { extra: { MCUBED_AR_SEND_ALLOWLIST: "other@example.com" }, label: "allowlist", autoSend: true },
    { extra: {}, label: "template", autoSend: false },
  ];
  for (let i = 0; i < cases.length; i++) {
    const env = sendEnv(cases[i].extra);
    const memory = createMemoryArStore();
    await seedMg(memory, { autoSend: cases[i].autoSend });
    const store = createHarnessStore(memory);
    const fetchMock = mockFetch();
    const result = await runMcubedAr({
      now: oct18Et(),
      store: store,
      env: env,
      fetchImpl: fetchMock.impl,
    });
    assert.equal(result.created.length, 1, cases[i].label + " creates");
    assert.equal(result.sent.length, 0, cases[i].label + " sends");
    assert.equal(result.heldEmails.length, 1, cases[i].label + " held");
    assert.equal(result.heldEmails[0].status, "held");
    assert.equal(result.heldEmails[0].error, HELD_CPO_LABEL);
    assert.equal(memory.emailLog.length, 1);
    if (cases[i].label !== "autosend") {
      assert.equal(Number(memory.emailLog[0].attempts) || 0, 0, cases[i].label + " generate-held is not claimed");
    }
    assert.equal(
      fetchMock.calls.filter(function (row) {
        return row.method === "POST";
      }).length,
      0,
      cases[i].label + " no post"
    );
  }
  const explicitHold = evaluateSendGates({
    env: sendEnv({ MCUBED_AR_AUTOSEND: "", MCUBED_AR_SEND_ALLOWLIST: "other@example.com" }),
    template: { autoSend: true, recipientEmail: TEST_TO },
    invoice: { source: "manual" },
    recipientEmail: TEST_TO,
    explicit: true,
  });
  assert.equal(explicitHold.send, false);
  const explicitOk = evaluateSendGates({
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    template: { autoSend: false, recipientEmail: TEST_TO },
    invoice: { source: "manual" },
    recipientEmail: TEST_TO,
    explicit: true,
  });
  assert.equal(explicitOk.send, true);
});

test("dry run writes nothing", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const writesBefore = store.writeCount();
  const preview = await dryRunPayload({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
  });
  assert.equal(preview.today, "2026-10-18");
  assert.equal(preview.wouldCreate.length, 1);
  assert.equal(preview.wouldSend.length, 1);
  assert.equal(preview.held.length, 0);
  assert.equal(store.writeCount(), writesBefore);
  assert.equal(memory.invoices.length, 0);
  assert.equal(memory.emailLog.length, 0);
  const heldPreview = await dryRunPayload({
    now: oct18Et(),
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
  });
  assert.equal(heldPreview.wouldCreate.length, 1);
  assert.equal(heldPreview.wouldSend.length, 0);
  assert.equal(heldPreview.held.length, 1);
  assert.equal(store.writeCount(), writesBefore);
});

test("guard 403 for tenant admin, salesman, Demo, and Master+demo-mode", async function () {
  assert.equal(canAccessMcubedArAdmin({ isMaster: false, userId: "t1" }), false);
  assert.equal(canAccessMcubedArAdmin({ isMaster: false, userId: "s1" }), false);
  assert.equal(canAccessMcubedArAdmin({ isMaster: false, forceDemo: true, demoMode: true, username: "Demo" }), false);
  assert.equal(canAccessMcubedArAdmin({ isMaster: true, forceDemo: false, demoMode: true, userId: "m1" }), false);
  assert.equal(canAccessMcubedArAdmin({ isMaster: true, forceDemo: false, demoMode: false, userId: "m1" }), true);

  const user = {
    userId: "m1",
    username: "master",
    isMaster: true,
    forceDemo: false,
    demoMode: true,
  };
  setSessionAuthForTests(async function () {
    return { user: user };
  });
  setMcubedArAuthForTests(async function () {
    return { user: user };
  });
  const denied = await requireMcubedArAdmin();
  assert.equal(denied.ok, false);
  if (!denied.ok) {
    assert.equal(denied.response.status, 403);
    assert.deepEqual(await denied.response.json(), { error: "Forbidden" });
  }
});

test("PDF and HTML render required invoice fields", function () {
  const invoice = {
    id: "inv-1",
    source: "template" as const,
    displayNumber: "MCBI-000001",
    mcbiNumber: "MCBI-000001",
    externalInvNo: null,
    tenantId: "tenant-mg",
    customerName: "MG",
    customerKey: "tenant-mg",
    amountCents: 240000,
    invoiceDate: "2026-10-18",
    periodStart: "2026-10-18",
    periodEnd: "2027-01-17",
    templateId: "tmpl-mg",
    status: "open" as const,
    paidDate: null,
    paidLedgerId: null,
    email: null,
  };
  const pdf = buildInvoicePdf(invoice).toString("latin1");
  assert.equal(pdf.slice(0, 8), "%PDF-1.4");
  assert.ok(pdf.indexOf(MCUBED_AR_ISSUER) >= 0);
  assert.ok(pdf.indexOf("MCBI-000001") >= 0);
  assert.ok(pdf.indexOf("2026-10-18") >= 0);
  assert.ok(pdf.indexOf("2027-01-17") >= 0);
  assert.ok(pdf.indexOf("$2,400.00") >= 0);
  assert.ok(pdf.indexOf("MG") >= 0);
  assert.ok(pdf.indexOf(MCUBED_AR_TERMS) >= 0);
  assert.ok(pdf.indexOf(MCUBED_AR_CONTACT) >= 0);
  const html = buildInvoiceEmailHtml(invoice);
  assert.ok(html.indexOf(MCUBED_AR_ISSUER) >= 0);
  assert.ok(html.indexOf("MCBI-000001") >= 0);
  assert.ok(html.indexOf("$2,400.00") >= 0);
  assert.equal(invoiceEmailSubject(invoice), "Invoice MCBI-000001 from M Cubed Business Insights");
  assert.equal(formatArAmountCents(240000), "$2,400.00");
  assert.equal(formatArAmountCents(199), "$1.99");
  assert.equal(formatArAmountCents(-4010), "-$40.10");
  const docSrc = readFileSync(join(ROOT, "app/lib/mcubedArRun/document.ts"), "utf8");
  assert.doesNotMatch(docSrc, /cents\s*\/\s*100/);
});

test("send response email shape uses InvoiceEmail camelCase", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const result = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: mockFetch().impl,
  });
  const shape = serializeArEmail(result.sent[0]);
  assert.ok(shape);
  assert.equal(shape!.status, "sent");
  assert.equal(shape!.deliveryStatus, "delivered");
  assert.equal(shape!.resendId, "re_test_1");
  assert.equal(shape!.toEmail, TEST_TO);
  assert.ok(shape!.sentAt);
  assert.equal(shape!.error, null);
  assert.equal(shape!.sendGate, "allowed");
});

test("serializeArEmail includes error, sendGate, and deliveryStatus for the admin UI", function () {
  const held = serializeArEmail({
    id: "e-held",
    invoice_id: "i-held",
    to_email: "qa-offlist@qa.invalid",
    idempotency_key: "k-held",
    status: "held",
    resend_id: null,
    error: HELD_CPO_LABEL,
    attempts: 0,
    sent_at: null,
    delivery_status: null,
    delivery_checked_at: null,
  });
  assert.ok(held);
  assert.equal(held!.status, "held");
  assert.equal(held!.error, HELD_CPO_LABEL);
  assert.equal(held!.sendGate, "held");
  assert.equal(held!.deliveryStatus, null);

  const bounced = serializeArEmail({
    id: "e-bounce",
    invoice_id: "i-bounce",
    to_email: TEST_TO,
    idempotency_key: "k-bounce",
    status: "sent",
    resend_id: "re_bounce",
    error: null,
    attempts: 1,
    sent_at: "2026-11-10T15:00:00.000Z",
    delivery_status: "bounced",
    delivery_checked_at: "2026-11-10T15:01:00.000Z",
  });
  assert.ok(bounced);
  assert.equal(bounced!.error, null);
  assert.equal(bounced!.sendGate, "allowed");
  assert.equal(bounced!.deliveryStatus, "bounced");
  assert.equal(serializeArEmail(null), null);
});

test("delivery refresh updates non-terminal last_event and swallows retrieve errors", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  let lastEvent = "delivery_delayed";
  let failRetrieve = false;
  const impl = async function (input: string | URL, init?: RequestInit) {
    const url = String(input);
    const method = String((init && init.method) || "GET").toUpperCase();
    if (method === "POST") return new Response(JSON.stringify({ id: "re_delay_1" }), { status: 200 });
    if (failRetrieve) return new Response("nope", { status: 500 });
    return new Response(JSON.stringify({ id: "re_delay_1", last_event: lastEvent }), { status: 200 });
  };
  const first = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: impl,
  });
  assert.equal(first.sent[0].delivery_status, null);
  assert.ok(first.sent[0].delivery_checked_at);
  lastEvent = "delivered";
  const refreshed = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: impl,
  });
  assert.equal(refreshed.created.length, 0);
  assert.equal(refreshed.sent.length, 0);
  assert.equal(refreshed.deliveryRefreshed, 1);
  const email = await store.findEmailByInvoice(first.created[0].id);
  assert.equal(email && email.delivery_status, "delivered");
  failRetrieve = true;
  lastEvent = "bounced";
  const afterError = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: impl,
  });
  assert.equal(afterError.deliveryRefreshed, 0);
  const still = await store.findEmailByInvoice(first.created[0].id);
  assert.equal(still && still.delivery_status, "delivered");
});

test("nextInvoiceNumber claims via tagged-template UPDATE RETURNING", async function () {
  let nextNo = 1;
  const tx: ArSql = async function (_strings, ..._values) {
    const claimed = nextNo;
    nextNo += 1;
    return [{ claimed: claimed }];
  };
  assert.equal(await nextInvoiceNumber(tx), "MCBI-000001");
  assert.equal(await nextInvoiceNumber(tx), "MCBI-000002");
});

test("paused templates do not generate and there is no resume backfill", async function () {
  const memory = createMemoryArStore();
  setMcubedArSqlForTests(createMemoryArSql(memory));
  const template = await createTemplate({
    customerName: "Paused Co",
    cycle: "monthly",
    amountCents: 1000,
    recipientEmail: TEST_TO,
    startDate: "2026-10-18",
    autoSend: true,
    createdBy: "master",
  });
  memory.templates[0].active = false;
  memory.templates[0].paused_at = "2026-10-01T00:00:00.000Z";
  const store = createHarnessStore(memory);
  const result = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: mockFetch().impl,
  });
  assert.equal(result.created.length, 0);
  assert.equal(memory.invoices.length, 0);
  void template;
});

test("one email_log row per invoice even after rerun and explicit send", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const fetchMock = mockFetch();
  const first = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  const again = await sendInvoiceExplicit({
    invoiceId: first.created[0].id,
    store: store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(memory.emailLog.length, 1);
  assert.equal(again.ok, false);
  if (!again.ok) assert.equal(again.status, 409);
});

test("claim-time gate re-check holds a pending row when AUTOSEND is off", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const created = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  assert.equal(created.created.length, 1);
  const email = await store.findEmailByInvoice(created.created[0].id);
  assert.ok(email);
  await store.saveEmailLog({ ...email!, status: "pending", error: null, attempts: 0 });
  const fetchMock = mockFetch();
  const result = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(result.created.length, 0);
  assert.equal(result.sent.length, 0);
  assert.equal(result.heldEmails.length, 1);
  assert.equal(result.heldEmails[0].status, "held");
  assert.equal(memory.emailLog.length, 1);
  assert.equal(
    fetchMock.calls.filter(function (row) {
      return row.method === "POST";
    }).length,
    0
  );
});

test("explicit send may claim a held row once the allowlist passes", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const generated = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  const email = await store.findEmailByInvoice(generated.created[0].id);
  assert.ok(email);
  await store.saveEmailLog({ ...email!, status: "held", error: HELD_CPO_LABEL });
  const fetchMock = mockFetch();
  const result = await sendInvoiceExplicit({
    invoiceId: generated.created[0].id,
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.email.status, "sent");
    assert.equal(result.email.resend_id, "re_test_1");
  }
  assert.equal(memory.emailLog.length, 1);
  assert.equal(
    fetchMock.calls.filter(function (row) {
      return row.method === "POST";
    }).length,
    1
  );
});

test("MCUBED_AR_AUTOSEND is on only when it is exactly true", function () {
  assert.equal(autosendEnabled({ MCUBED_AR_AUTOSEND: "true" }), true);
  assert.equal(autosendEnabled({ MCUBED_AR_AUTOSEND: "1" }), false);
  assert.equal(autosendEnabled({ MCUBED_AR_AUTOSEND: "yes" }), false);
  assert.equal(autosendEnabled({ MCUBED_AR_AUTOSEND: "on" }), false);
  assert.equal(autosendEnabled({ MCUBED_AR_AUTOSEND: "TRUE" }), false);
  assert.equal(autosendEnabled({ MCUBED_AR_AUTOSEND: "true " }), false);
  assert.equal(autosendEnabled({}), false);
  assert.equal(
    evaluateSendGates({
      env: sendEnv({ MCUBED_AR_AUTOSEND: "1" }),
      template: { autoSend: true, recipientEmail: TEST_TO },
      invoice: { source: "template" },
      recipientEmail: TEST_TO,
    }).send,
    false
  );
});

test("cron Bearer CRON_SECRET is compared in constant time", function () {
  const secret = "cron-secret-value";
  const good = new Request("http://local/api/cron/mcubed-ar", {
    headers: { authorization: "Bearer " + secret },
  });
  const wrong = new Request("http://local/api/cron/mcubed-ar", {
    headers: { authorization: "Bearer other-secret-val" },
  });
  const short = new Request("http://local/api/cron/mcubed-ar", {
    headers: { authorization: "Bearer x" },
  });
  const missing = new Request("http://local/api/cron/mcubed-ar");
  assert.equal(cronAuthorized(good, { CRON_SECRET: secret }), true);
  assert.equal(cronAuthorized(wrong, { CRON_SECRET: secret }), false);
  assert.equal(cronAuthorized(short, { CRON_SECRET: secret }), false);
  assert.equal(cronAuthorized(good, { CRON_SECRET: "" }), false);
  assert.equal(cronAuthorized(good, {}), false);
  assert.equal(cronAuthorized(missing, { CRON_SECRET: secret }), false);
});

test("isoStamp converts Date, string, and null timestamps", function () {
  const d = new Date("2026-10-18T16:00:00.000Z");
  assert.equal(isoStamp(d), "2026-10-18T16:00:00.000Z");
  assert.equal(isoStamp("2026-10-18T16:00:00.000Z"), "2026-10-18T16:00:00.000Z");
  assert.equal(isoStamp(null), null);
  assert.equal(isoStamp(""), null);
  const locale = isoStamp(d.toString());
  assert.ok(locale);
  assert.match(locale!, /^\d{4}-\d{2}-\d{2}T/);
  assert.doesNotMatch(locale!, /GMT/i);
});

test("createPostgresStore uses neon function form with no .query", async function () {
  const calls: { text: string; params: unknown[] }[] = [];
  const sentAt = new Date("2026-10-18T16:00:00.000Z");
  const checkedAt = new Date("2026-10-18T16:05:00.000Z");
  const createdAt = new Date("2026-10-18T15:00:00.000Z");
  const row = {
    id: "e1",
    invoice_id: "inv-1",
    to_email: TEST_TO,
    idempotency_key: "inv-1",
    status: "pending",
    resend_id: null,
    error: null,
    attempts: 0,
    sent_at: sentAt,
    delivery_status: null,
    delivery_checked_at: checkedAt,
    created_at: createdAt,
  };
  async function sql(text: string, params?: unknown[]) {
    assert.equal(typeof (sql as { query?: unknown }).query, "undefined");
    calls.push({ text: text, params: params || [] });
    if (text.indexOf("INSERT INTO") >= 0 && text.indexOf("mcubed_ar_email_log") >= 0) {
      return [
        {
          ...row,
          idempotency_key: params && params[3],
          to_email: params && params[2],
          status: params && params[4],
        },
      ];
    }
    if (text.indexOf("WHERE invoice_id = $1") >= 0) {
      return [];
    }
    if (text.indexOf("status = 'sending'") >= 0) {
      return [{ ...row, status: "sending", attempts: 1, sent_at: sentAt, delivery_checked_at: checkedAt, created_at: createdAt }];
    }
    if (text.indexOf("status = 'sent'") >= 0) {
      return [{ ...row, status: "sent", resend_id: params && params[1], sent_at: sentAt, delivery_checked_at: checkedAt, created_at: createdAt }];
    }
    return [{ ...row, sent_at: sentAt, delivery_checked_at: checkedAt, created_at: createdAt }];
  }
  const store = createPostgresStore({ sql: sql });
  const found = await store.findEmailById("e1");
  assert.equal(found && found.id, "e1");
  assert.equal(found && found.sent_at, "2026-10-18T16:00:00.000Z");
  assert.equal(found && found.delivery_checked_at, "2026-10-18T16:05:00.000Z");
  assert.doesNotMatch(found && found.sent_at ? found.sent_at : "", /GMT/i);
  const claimed = await store.claimEmailLog("e1");
  assert.ok(claimed);
  assert.equal(claimed && claimed.status, "sending");
  assert.match(calls[1].text, /resend_id IS NULL/);
  assert.match(calls[1].text, /attempts < 3/);
  await store.listSendableEmails();
  assert.match(calls[2].text, /resend_id IS NULL/);
  const saved = await store.saveEmailLog({
    ...claimed!,
    status: "sent",
    resend_id: "re_1",
    sent_at: claimed!.sent_at,
    delivery_checked_at: claimed!.delivery_checked_at,
  });
  assert.equal(saved.sent_at, "2026-10-18T16:00:00.000Z");
  const write = calls.filter(function (row) {
    return row.text.indexOf("SET status = $2") >= 0;
  })[0];
  assert.ok(write);
  assert.equal(write.params[5], "2026-10-18T16:00:00.000Z");
  assert.equal(write.params[7], "2026-10-18T16:05:00.000Z");
  assert.doesNotMatch(String(write.params[5] || ""), /GMT/i);
  const inserted = await store.insertEmailLog({
    invoice_id: "inv-1",
    to_email: TEST_TO,
    status: "pending",
  });
  assert.equal(inserted.idempotency_key, "inv-1");
  const upsert = calls.filter(function (row) {
    return row.text.indexOf("ON CONFLICT (invoice_id)") >= 0;
  })[0];
  assert.ok(upsert);
  assert.match(upsert.text, /public\.mcubed_ar_email_log/);
  assert.match(upsert.text, /status NOT IN \('sent', 'sending'\)/);
  assert.equal(upsert.params[3], "inv-1");
});

test("createPostgresStore persists delivery_status on sent rows without using the harness", async function () {
  const db: Record<string, unknown> = {
    id: "e1",
    invoice_id: "inv-1",
    to_email: TEST_TO,
    idempotency_key: "inv-1",
    status: "sent",
    resend_id: "re_sql_1",
    error: null,
    attempts: 1,
    sent_at: "2026-10-18T16:00:00.000Z",
    delivery_status: null,
    delivery_checked_at: null,
  };
  const calls: { text: string; params: unknown[] }[] = [];
  async function sql(text: string, params?: unknown[]) {
    calls.push({ text: text, params: params || [] });
    if (text.indexOf("UPDATE") >= 0 && text.indexOf("status <> 'sent'") >= 0) {
      return [];
    }
    if (text.indexOf("UPDATE") >= 0 && text.indexOf("SET delivery_status") >= 0 && text.indexOf("status = $2") < 0) {
      const current = String(db.delivery_status || "");
      if (current !== "delivered" && current !== "bounced" && current !== "failed" && current !== "complained") {
        db.delivery_status = params && params[1];
      }
      db.delivery_checked_at = params && params[2];
      return [{ ...db }];
    }
    if (text.indexOf("SELECT") >= 0) return [{ ...db }];
    return [{ ...db }];
  }
  const store = createPostgresStore({ sql: sql });
  const email = await store.findEmailById("e1");
  assert.ok(email);
  const next = await captureDeliveryStatus({
    email: email!,
    store: store,
    env: sendEnv(),
    fetchImpl: async function () {
      return new Response(JSON.stringify({ id: "re_sql_1", last_event: "delivered" }), { status: 200 });
    },
    now: oct18Et(),
  });
  assert.equal(db.delivery_status, "delivered", "Postgres row must store delivered");
  assert.equal(next.delivery_status, "delivered");
  assert.equal(db.status, "sent");
  const deliveryWrite = calls.filter(function (row) {
    return row.text.indexOf("UPDATE") >= 0 && row.text.indexOf("delivery_status") >= 0 && row.text.indexOf("status <> 'sent'") < 0;
  })[0];
  assert.ok(deliveryWrite, "dedicated delivery UPDATE must run on sent rows");
  assert.doesNotMatch(deliveryWrite.text, /status = \$2/);
  assert.doesNotMatch(deliveryWrite.text, /\bpending\b/);
  assert.doesNotMatch(deliveryWrite.text, /status = 'sending'/);
  await captureDeliveryStatus({
    email: { ...email!, delivery_status: "delivered", resend_id: "re_sql_1" },
    store: store,
    env: sendEnv(),
    fetchImpl: async function () {
      return new Response(JSON.stringify({ id: "re_sql_1", last_event: "bounced" }), { status: 200 });
    },
    now: oct18Et(),
  });
  assert.equal(db.delivery_status, "delivered");
  assert.equal(db.status, "sent");
});

test("harness saveEmailLog does not persist delivery on sent rows; updateDeliveryStatus does", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  await seeded.store.markEmailSent({
    id: email!.id,
    resendId: "re_keep",
    sentAt: "2026-10-18T16:00:00.000Z",
  });
  await seeded.store.saveEmailLog({
    ...email!,
    status: "sent",
    resend_id: "re_keep",
    delivery_status: "delivered",
    delivery_checked_at: "2026-10-18T16:05:00.000Z",
  });
  const afterSave = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  assert.equal(afterSave && afterSave.status, "sent");
  assert.equal(afterSave && afterSave.delivery_status, null);
  const updated = await seeded.store.updateDeliveryStatus({
    id: email!.id,
    deliveryStatus: "delivered",
    deliveryCheckedAt: "2026-10-18T16:05:00.000Z",
  });
  assert.equal(updated && updated.delivery_status, "delivered");
  assert.equal(updated && updated.status, "sent");
  const persisted = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  assert.equal(persisted && persisted.delivery_status, "delivered");
  assert.equal(persisted && persisted.status, "sent");
  const bounced = await seeded.store.updateDeliveryStatus({
    id: email!.id,
    deliveryStatus: "bounced",
    deliveryCheckedAt: "2026-10-18T16:10:00.000Z",
  });
  assert.equal(bounced && bounced.delivery_status, "delivered");
  assert.equal(bounced && bounced.status, "sent");
});

test("store SQL never uses untyped $n IS [NOT] NULL", function () {
  const storeSrc = readFileSync(join(ROOT, "app/lib/mcubedArRun/store.ts"), "utf8");
  const runRoute = readFileSync(join(ROOT, "app/api/admin/ar/run/route.ts"), "utf8");
  const sendRoute = readFileSync(join(ROOT, "app/api/admin/ar/invoices/[id]/send/route.ts"), "utf8");
  const pdfRoute = readFileSync(join(ROOT, "app/api/admin/ar/invoices/[id]/pdf/route.ts"), "utf8");
  const untyped = /\$\d+\s+IS\s+(NOT\s+)?NULL/;
  assert.doesNotMatch(storeSrc, untyped);
  assert.doesNotMatch(runRoute, untyped);
  assert.doesNotMatch(sendRoute, untyped);
  assert.doesNotMatch(pdfRoute, untyped);
  assert.match(storeSrc, /\$3::text IS NOT NULL/);
});

test("saveEmailLog $3 IS NOT NULL is 42P08 on real Postgres; $3::text passes", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE public.mcubed_ar_email_log (
        id uuid PRIMARY KEY,
        invoice_id uuid,
        to_email text,
        idempotency_key text,
        status text NOT NULL DEFAULT 'pending',
        resend_id text,
        error text,
        attempts integer NOT NULL DEFAULT 0,
        sent_at timestamptz,
        delivery_status text,
        delivery_checked_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      INSERT INTO public.mcubed_ar_email_log (id, invoice_id, to_email, idempotency_key, status, attempts)
      VALUES ('00000000-0000-0000-0000-000000000000'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'mike@nipseytech.com', '11111111-1111-1111-1111-111111111111', 'pending', 0);
    `);
    const id = "00000000-0000-0000-0000-000000000000";
    const params = [id, "held", null, "x", 0, null, null, null];
    const untyped =
      "UPDATE public.mcubed_ar_email_log SET status = $2, resend_id = $3, error = $4, attempts = $5, sent_at = $6, delivery_status = $7, delivery_checked_at = $8 WHERE id = $1 AND status <> 'sent' AND (resend_id IS NULL OR $3 IS NOT NULL) RETURNING id";
    let untypedCode = "";
    let untypedMessage = "";
    try {
      await db.query(untyped, params);
    } catch (err) {
      untypedCode = String((err as { code?: unknown }).code || "");
      untypedMessage = String((err as { message?: unknown }).message || err);
      if (!untypedCode && untypedMessage.indexOf("42P08") >= 0) untypedCode = "42P08";
    }
    assert.equal(untypedCode, "42P08", untypedMessage || "uncasted $3 IS NOT NULL must raise 42P08");
    const storeSrc = readFileSync(join(ROOT, "app/lib/mcubedArRun/store.ts"), "utf8");
    const liveMatch = storeSrc.match(
      /UPDATE public\.mcubed_ar_email_log SET status = \$2::text[\s\S]*?RETURNING /
    );
    assert.ok(liveMatch, "live saveEmailLog SQL must be present");
    const liveSql = liveMatch![0] + "id";
    assert.match(liveSql, /\$3::text IS NOT NULL/);
    const live = await db.query(liveSql, params);
    assert.equal(live.rows.length, 1);
    await db.exec(
      "UPDATE public.mcubed_ar_email_log SET status = 'pending', error = NULL WHERE id = '00000000-0000-0000-0000-000000000000'::uuid"
    );
    async function sql(textSql: string, queryParams?: unknown[]) {
      return (await db.query(textSql, queryParams || [])).rows;
    }
    const store = createPostgresStore({ sql: sql });
    const saved = await store.saveEmailLog({
      id: id,
      invoice_id: "11111111-1111-1111-1111-111111111111",
      to_email: TEST_TO,
      idempotency_key: "11111111-1111-1111-1111-111111111111",
      status: "held",
      resend_id: null,
      error: "x",
      attempts: 0,
      sent_at: null,
      delivery_status: null,
      delivery_checked_at: null,
    });
    assert.equal(saved.status, "held");
    assert.equal(saved.resend_id, null);
    const rows = await db.query("SELECT status, resend_id, error FROM public.mcubed_ar_email_log WHERE id = $1", [id]);
    assert.equal(rows.rows[0].status, "held");
    assert.equal(rows.rows[0].error, "x");
  } finally {
    await db.close();
  }
});

test("createPostgresStore releaseStuckSending uses a 10 minute age threshold", async function () {
  assert.equal(STUCK_SEND_AGE_MINUTES, 10);
  const calls: { text: string; params: unknown[] }[] = [];
  async function sql(text: string, params?: unknown[]) {
    calls.push({ text: text, params: params || [] });
    return [];
  }
  const store = createPostgresStore({ sql: sql });
  await store.releaseStuckSending();
  assert.equal(calls.length, 1);
  assert.match(calls[0].text, /interval '10 minutes'/);
  assert.match(calls[0].text, /status = 'sending'/);
  assert.match(calls[0].text, /resend_id IS NULL/);
  assert.doesNotMatch(calls[0].text, /updated_at/);
});

test("send uses the constant From and does not require RESEND_FROM", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const env = sendEnv();
  delete env.RESEND_FROM;
  delete process.env.RESEND_FROM;
  const fetchMock = mockFetch();
  const result = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: env,
    fetchImpl: fetchMock.impl,
  });
  assert.equal(result.sent.length, 1);
  const posts = fetchMock.calls.filter(function (row) {
    return row.method === "POST";
  });
  assert.equal(posts.length, 1);
  assert.equal((posts[0].body as { from: string }).from, "M Cubed Business Insights <info@mcubedbi.net>");
});

test("failed rows stop after 3 attempts and are never claimed again", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const created = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  const email = await store.findEmailByInvoice(created.created[0].id);
  assert.ok(email);
  await store.saveEmailLog({ ...email!, status: "failed", error: "boom", attempts: 0, resend_id: null });
  const impl = async function () {
    return new Response("nope", { status: 500 });
  };
  for (let i = 0; i < MAX_SEND_ATTEMPTS; i++) {
    const result = await runMcubedAr({
      now: oct18Et(),
      store: store,
      env: sendEnv(),
      fetchImpl: impl,
    });
    assert.equal(result.sent.length, 0, "attempt " + String(i + 1));
    const row = await store.findEmailByInvoice(created.created[0].id);
    assert.equal(row && row.status, "failed");
    assert.equal(row && row.attempts, i + 1);
  }
  const terminal = await store.findEmailByInvoice(created.created[0].id);
  assert.equal(terminal && terminal.attempts, MAX_SEND_ATTEMPTS);
  assert.equal(await store.claimEmailLog(terminal!.id), null);
  assert.equal((await store.listSendableEmails()).length, 0);
  let posts = 0;
  const fourth = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: async function (input, init) {
      const method = String((init && init.method) || "GET").toUpperCase();
      if (method === "POST") posts += 1;
      return new Response("nope", { status: 500 });
    },
  });
  assert.equal(fourth.sent.length, 0);
  assert.equal(posts, 0);
  const still = await store.findEmailByInvoice(created.created[0].id);
  assert.equal(still && still.status, "failed");
  assert.equal(still && still.attempts, MAX_SEND_ATTEMPTS);
});

test("a row with resend_id is never reclaimed; delivery is re-polled instead", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const created = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  const email = await store.findEmailByInvoice(created.created[0].id);
  assert.ok(email);
  await store.saveEmailLog({
    ...email!,
    status: "failed",
    error: "after accept",
    attempts: 1,
    resend_id: "re_existing",
    delivery_status: null,
  });
  assert.equal(await store.claimEmailLog(email!.id), null);
  assert.equal((await store.listSendableEmails()).length, 0);
  let posts = 0;
  let gets = 0;
  const result = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: async function (input, init) {
      const method = String((init && init.method) || "GET").toUpperCase();
      if (method === "POST") {
        posts += 1;
        return new Response(JSON.stringify({ id: "re_should_not" }), { status: 200 });
      }
      gets += 1;
      return new Response(JSON.stringify({ id: "re_existing", last_event: "delivered" }), { status: 200 });
    },
  });
  assert.equal(posts, 0);
  assert.ok(gets >= 1);
  assert.equal(result.sent.length, 0);
  assert.equal(result.deliveryRefreshed, 1);
  const latest = await store.findEmailByInvoice(created.created[0].id);
  assert.equal(latest && latest.resend_id, "re_existing");
  assert.equal(latest && latest.delivery_status, "delivered");
});

function wrapStore(base: ArStore, overrides: Partial<ArStore>): ArStore {
  return {
    findTemplate: function (id) {
      return base.findTemplate(id);
    },
    findInvoice: function (id) {
      return base.findInvoice(id);
    },
    insertEmailLog: function (input) {
      return base.insertEmailLog(input);
    },
    findEmailByInvoice: function (id) {
      return base.findEmailByInvoice(id);
    },
    findEmailById: function (id) {
      return base.findEmailById(id);
    },
    claimEmailLog: function (id, from) {
      return base.claimEmailLog(id, from);
    },
    markEmailSent: function (input) {
      return base.markEmailSent(input);
    },
    saveEmailLog: function (row) {
      return base.saveEmailLog(row);
    },
    updateDeliveryStatus: function (input) {
      return base.updateDeliveryStatus(input);
    },
    holdEmailLog: function (id, error) {
      return base.holdEmailLog(id, error);
    },
    cancelEmailsForClosedInvoices: function () {
      return base.cancelEmailsForClosedInvoices();
    },
    releaseStuckSending: function () {
      return base.releaseStuckSending();
    },
    listSendableEmails: function () {
      return base.listSendableEmails();
    },
    listDeliveryRefreshBatch: function (limit) {
      return base.listDeliveryRefreshBatch(limit);
    },
    writeCount: function () {
      return base.writeCount();
    },
    ...overrides,
  };
}

test("a failure after Resend success keeps sent plus resend_id and is not reclaimed", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const base = createHarnessStore(memory);
  const created = await runMcubedAr({
    now: oct18Et(),
    store: base,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  const email = await base.findEmailByInvoice(created.created[0].id);
  assert.ok(email);
  await base.saveEmailLog({ ...email!, status: "pending", error: null, attempts: 0, resend_id: null });
  const store = wrapStore(base, {
    saveEmailLog: async function () {
      throw new Error('time zone "gmt-0400" not recognized');
    },
  });
  const fetchMock = mockFetch();
  const result = await sendInvoiceExplicit({
    invoiceId: created.created[0].id,
    store: store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
    now: oct18Et(),
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.email.status, "sent");
    assert.equal(result.email.resend_id, "re_test_1");
  }
  const stored = await base.findEmailByInvoice(created.created[0].id);
  assert.equal(stored && stored.status, "sent");
  assert.equal(stored && stored.resend_id, "re_test_1");
  assert.equal(await store.claimEmailLog(stored!.id), null);
  assert.equal((await store.listSendableEmails()).length, 0);
  let posts = 0;
  const cron = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv(),
    fetchImpl: async function (input, init) {
      const method = String((init && init.method) || "GET").toUpperCase();
      if (method === "POST") {
        posts += 1;
        return new Response(JSON.stringify({ id: "re_dup" }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: "re_test_1", last_event: "delivered" }), { status: 200 });
    },
  });
  assert.equal(cron.sent.length, 0);
  assert.equal(posts, 0);
});

test("delivery poll errors are caught and do not clear resend_id", async function () {
  const memory = createMemoryArStore();
  await seedMg(memory);
  const base = createHarnessStore(memory);
  const created = await runMcubedAr({
    now: oct18Et(),
    store: base,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  const email = await base.findEmailByInvoice(created.created[0].id);
  assert.ok(email);
  const sent = await base.markEmailSent({
    id: email!.id,
    resendId: "re_poll",
    sentAt: "2026-10-18T16:00:00.000Z",
  });
  const store = wrapStore(base, {
    updateDeliveryStatus: async function () {
      throw new Error("delivery write failed");
    },
  });
  const next = await captureDeliveryStatus({
    email: sent,
    store: store,
    env: sendEnv(),
    fetchImpl: mockFetch().impl,
    now: oct18Et(),
  });
  assert.equal(next.status, "sent");
  assert.equal(next.resend_id, "re_poll");
  const refreshed = await refreshDeliveryStatuses({
    store: store,
    env: sendEnv(),
    fetchImpl: mockFetch().impl,
    now: oct18Et(),
  });
  assert.equal(refreshed.updated, 1);
  const latest = await base.findEmailByInvoice(created.created[0].id);
  assert.equal(latest && latest.status, "sent");
  assert.equal(latest && latest.resend_id, "re_poll");
});

async function pendingOpenInvoice(memory: MemoryArStore) {
  await seedMg(memory);
  const store = createHarnessStore(memory);
  const created = await runMcubedAr({
    now: oct18Et(),
    store: store,
    env: sendEnv({ MCUBED_AR_AUTOSEND: "" }),
    fetchImpl: mockFetch().impl,
  });
  const email = await store.findEmailByInvoice(created.created[0].id);
  assert.ok(email);
  await store.saveEmailLog({ ...email!, status: "pending", error: null, attempts: 0, resend_id: null });
  return { store: store, invoiceId: created.created[0].id };
}

test("B1: cron does not send a voided invoice and holds the pending email_log", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  memory.invoices[0].status = "void";
  const fetchMock = mockFetch();
  const result = await runMcubedAr({
    now: oct18Et(),
    store: seeded.store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(result.sent.length, 0);
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  assert.equal(email && email.status, "held");
  assert.equal(email && email.error, INVOICE_NOT_OPEN_EMAIL);
  assert.equal(
    fetchMock.calls.filter(function (row) {
      return row.method === "POST";
    }).length,
    0
  );
});

test("B1: explicit send of a paid invoice is 409 and holds the email_log", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  memory.invoices[0].status = "paid";
  const fetchMock = mockFetch();
  const result = await sendInvoiceExplicit({
    invoiceId: seeded.invoiceId,
    store: seeded.store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 409);
    assert.equal(result.error, INVOICE_NOT_OPEN_EMAIL);
  }
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  assert.equal(email && email.status, "held");
  assert.equal(email && email.error, INVOICE_NOT_OPEN_EMAIL);
  assert.equal(fetchMock.calls.length, 0);
});

test("B1: pay or void between claim and Resend holds the row and does not send", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  let invoiceReads = 0;
  const store = wrapStore(seeded.store, {
    findInvoice: async function (id) {
      invoiceReads += 1;
      const inv = await seeded.store.findInvoice(id);
      if (!inv) return null;
      if (invoiceReads >= 2) return { ...inv, status: "paid" as const };
      return inv;
    },
  });
  const fetchMock = mockFetch();
  const result = await sendPendingArEmails({
    store: store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(result.sent.length, 0);
  assert.equal(
    fetchMock.calls.filter(function (row) {
      return row.method === "POST";
    }).length,
    0
  );
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  assert.equal(email && email.status, "held");
  assert.equal(email && email.error, INVOICE_NOT_OPEN_EMAIL);
});

test("B5: saveEmailLog and holdEmailLog cannot move a sent row backwards", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  const existing = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  await seeded.store.markEmailSent({ id: existing!.id, resendId: "re_keep", sentAt: "2026-10-18T16:00:00.000Z" });
  const saved = await seeded.store.saveEmailLog({
    ...existing!,
    status: "pending",
    resend_id: null,
    error: null,
  });
  assert.equal(saved.status, "sent");
  assert.equal(saved.resend_id, "re_keep");
  const held = await seeded.store.holdEmailLog(existing!.id, HELD_CPO_LABEL);
  assert.equal(held && held.status, "sent");
  assert.equal(held && held.resend_id, "re_keep");
});

test("B3: insertEmailLog does not move a sent row back to pending or held", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  const existing = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  assert.ok(existing);
  await seeded.store.markEmailSent({ id: existing!.id, resendId: "re_keep", sentAt: "2026-10-18T16:00:00.000Z" });
  const raced = await seeded.store.insertEmailLog({
    invoice_id: seeded.invoiceId,
    to_email: TEST_TO,
    status: "pending",
    error: null,
  });
  assert.equal(raced.status, "sent");
  assert.equal(raced.resend_id, "re_keep");
  const held = await seeded.store.insertEmailLog({
    invoice_id: seeded.invoiceId,
    to_email: TEST_TO,
    status: "held",
    error: HELD_CPO_LABEL,
  });
  assert.equal(held.status, "sent");
  assert.equal(held.resend_id, "re_keep");
  assert.equal(memory.emailLog.length, 1);
});

test("B4: DB idempotency_key is the invoice id; Resend header stays prefixed", async function () {
  assert.equal(dbEmailIdempotencyKey("inv-uuid"), "inv-uuid");
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  assert.equal(email && email.idempotency_key, seeded.invoiceId);
  const fetchMock = mockFetch();
  const sent = await sendInvoiceExplicit({
    invoiceId: seeded.invoiceId,
    store: seeded.store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(sent.ok, true);
  assert.equal(fetchMock.calls[0].headers["idempotency-key"], "mcubed-ar-" + seeded.invoiceId);
});

test("B6: stuck sending rows are released; missing invoice after claim is not left sending", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  const claimed = await seeded.store.claimEmailLog(email!.id);
  assert.equal(claimed && claimed.status, "sending");
  const tooNew = await seeded.store.releaseStuckSending();
  assert.equal(tooNew.length, 0);
  const ageMs = (STUCK_SEND_AGE_MINUTES + 1) * 60 * 1000;
  for (let i = 0; i < memory.emailLog.length; i++) {
    if (String(memory.emailLog[i].id) !== claimed!.id) continue;
    memory.emailLog[i].delivery_checked_at = new Date(Date.now() - ageMs).toISOString();
  }
  const released = await seeded.store.releaseStuckSending();
  assert.equal(released.length, 1);
  assert.equal(released[0].status, "pending");
  const missing = wrapStore(seeded.store, {
    findInvoice: async function () {
      return null;
    },
  });
  const pendingAgain = await missing.findEmailByInvoice(seeded.invoiceId);
  await missing.saveEmailLog({ ...pendingAgain!, status: "pending", attempts: 0, resend_id: null, error: null });
  await sendPendingArEmails({
    store: missing,
    env: sendEnv(),
    fetchImpl: mockFetch().impl,
  });
  const after = await missing.findEmailByInvoice(seeded.invoiceId);
  assert.equal(after && after.status, "failed");
  assert.equal(after && after.error, "Invoice not found");
});

test("N2: overlapping run does not release a fresh claim or double-send", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  const invoice = await seeded.store.findInvoice(seeded.invoiceId);
  assert.ok(email);
  assert.ok(invoice);
  const ageMs = (STUCK_SEND_AGE_MINUTES + 1) * 60 * 1000;
  for (let i = 0; i < memory.emailLog.length; i++) {
    if (String(memory.emailLog[i].id) !== email!.id) continue;
    memory.emailLog[i].created_at = new Date(Date.now() - ageMs).toISOString();
  }
  let posts = 0;
  let overlappingSent = -1;
  const impl = async function (input: string | URL, init?: RequestInit) {
    const url = String(input);
    const method = String((init && init.method) || "GET").toUpperCase();
    if (method === "POST") {
      posts += 1;
      if (posts === 1) {
        const overlap = await sendPendingArEmails({
          store: seeded.store,
          env: sendEnv(),
          fetchImpl: impl,
        });
        overlappingSent = overlap.sent.length;
      }
      return new Response(JSON.stringify({ id: "re_once" }), { status: 200 });
    }
    if (method === "GET" && url.indexOf("https://api.resend.com/emails/") === 0) {
      return new Response(JSON.stringify({ id: "re_once", last_event: "delivered" }), { status: 200 });
    }
    throw new Error("unexpected fetch " + method + " " + url);
  };
  const claimed = await seeded.store.claimEmailLog(email!.id);
  assert.equal(claimed && claimed.status, "sending");
  const notReleased = await seeded.store.releaseStuckSending();
  assert.equal(notReleased.length, 0);
  const result = await sendClaimedEmail({
    store: seeded.store,
    invoice: invoice!,
    email: claimed!,
    env: sendEnv(),
    fetchImpl: impl,
  });
  assert.equal(result.email.status, "sent");
  assert.equal(overlappingSent, 0);
  assert.equal(posts, 1);
  const second = await sendPendingArEmails({
    store: seeded.store,
    env: sendEnv(),
    fetchImpl: impl,
  });
  assert.equal(second.sent.length, 0);
  assert.equal(posts, 1);
});

test("B7: cron does not send a pending email after the template is paused", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  memory.templates[0].active = false;
  const fetchMock = mockFetch();
  const result = await runMcubedAr({
    now: oct18Et(),
    store: seeded.store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
  });
  assert.equal(result.sent.length, 0);
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  assert.equal(email && email.status, "held");
  assert.equal(
    fetchMock.calls.filter(function (row) {
      return row.method === "POST";
    }).length,
    0
  );
});

test("B8: manual resend of a failed row requires confirm and uses a new Resend key", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  await seeded.store.saveEmailLog({ ...email!, status: "failed", error: "boom", attempts: 1, resend_id: null });
  const denied = await sendInvoiceExplicit({
    invoiceId: seeded.invoiceId,
    store: seeded.store,
    env: sendEnv(),
    fetchImpl: mockFetch().impl,
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) {
    assert.equal(denied.status, 409);
    assert.equal(denied.error, RESEND_CONFIRM_ERROR);
  }
  const fetchMock = mockFetch();
  const confirmed = await sendInvoiceExplicit({
    invoiceId: seeded.invoiceId,
    store: seeded.store,
    env: sendEnv(),
    fetchImpl: fetchMock.impl,
    confirmResend: true,
  });
  assert.equal(confirmed.ok, true);
  assert.equal(fetchMock.calls[0].headers["idempotency-key"], "mcubed-ar-" + seeded.invoiceId + "-r2");
});

test("wiring: real mcubedAr imports, no shims, cron, no AUTOSEND default", function () {
  assert.equal(existsSync(join(ROOT, "app/lib/mcubedArRun/prA.ts")), false);
  assert.equal(existsSync(join(ROOT, "app/lib/mcubedArRun/requireMcubedArAdmin.ts")), false);
  assert.equal(existsSync(join(ROOT, "app/lib/mcubedAr/index.ts")), true);

  const schema = readFileSync(join(ROOT, "app/lib/mcubedAr/schema.sql"), "utf8");
  assert.match(schema, /delivery_status text/);
  assert.match(schema, /delivery_checked_at timestamptz/);
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS mcubed_ar_email_log_invoice_uidx/);
  assert.doesNotMatch(schema, /ALTER\s+TABLE/i);
  assert.doesNotMatch(schema, /\bnte_/i);

  const vercel = readFileSync(join(ROOT, "vercel.json"), "utf8");
  assert.match(vercel, /\/api\/cron\/mcubed-ar/);
  assert.match(vercel, /\*\/15 \* \* \* \*/);
  assert.doesNotMatch(vercel, /MCUBED_AR_AUTOSEND/);

  const cron = readFileSync(join(ROOT, "app/api/cron/mcubed-ar/route.ts"), "utf8");
  assert.match(cron, /cronAuthorized/);
  const cronAuth = readFileSync(join(ROOT, "app/lib/mcubedArRun/cronAuth.ts"), "utf8");
  assert.match(cronAuth, /CRON_SECRET/);
  assert.match(cronAuth, /timingSafeEqual/);
  const storeSrc = readFileSync(join(ROOT, "app/lib/mcubedArRun/store.ts"), "utf8");
  assert.match(storeSrc, /await sql\(textSql, params\)/);
  assert.match(storeSrc, /getArSql\(\)/);
  assert.doesNotMatch(storeSrc, /sql\.query/);
  assert.doesNotMatch(storeSrc, /from \"\.\.\/db\"/);
  assert.match(storeSrc, /resend_id IS NULL AND attempts </);
  assert.match(storeSrc, /isoStamp\(/);
  assert.match(storeSrc, /public\.mcubed_ar_email_log/);
  assert.match(storeSrc, /dbEmailIdempotencyKey/);
  assert.match(storeSrc, /status NOT IN \('sent', 'sending'\)/);
  assert.match(storeSrc, /cancelEmailsForClosedInvoices/);
  assert.match(storeSrc, /releaseStuckSending/);
  const deliverySrc = readFileSync(join(ROOT, "app/lib/mcubedArRun/delivery.ts"), "utf8");
  assert.match(deliverySrc, /updateDeliveryStatus/);
  assert.doesNotMatch(deliverySrc, /saveEmailLog/);
  const sendSrc = readFileSync(join(ROOT, "app/lib/mcubedArRun/send.ts"), "utf8");
  assert.match(sendSrc, /markEmailSent/);
  assert.match(sendSrc, /status: 500, error: \"Request failed\"/);
  assert.doesNotMatch(sendSrc, /status: 400, error: result\.email\.error/);
  assert.match(sendSrc, /live\.status !== \"open\"/);
  assert.match(storeSrc, /STUCK_SEND_AGE_MINUTES/);
  assert.match(storeSrc, /updateDeliveryStatus/);
  assert.match(storeSrc, /SET delivery_status = CASE/);
  assert.match(storeSrc, /\$3::text IS NOT NULL/);
  assert.doesNotMatch(storeSrc, /\$\d+\s+IS\s+(NOT\s+)?NULL/);
  assert.doesNotMatch(schema, /mcubed_ar_email_log[\s\S]*updated_at/);

  const runRoute = readFileSync(join(ROOT, "app/api/admin/ar/run/route.ts"), "utf8");
  const sendRoute = readFileSync(join(ROOT, "app/api/admin/ar/invoices/[id]/send/route.ts"), "utf8");
  const pdfRoute = readFileSync(join(ROOT, "app/api/admin/ar/invoices/[id]/pdf/route.ts"), "utf8");
  assert.match(runRoute, /requireMcubedArAdmin/);
  assert.match(sendRoute, /requireMcubedArAdmin/);
  assert.match(pdfRoute, /requireMcubedArAdmin/);
  assert.match(runRoute, /arErrorResponse/);
  assert.match(sendRoute, /arErrorResponse/);
  assert.match(pdfRoute, /arErrorResponse/);
  assert.match(sendRoute, /idFromParams/);
  assert.match(pdfRoute, /idFromParams/);
  assert.match(runRoute, /from \"\.\.\/\.\.\/\.\.\/\.\.\/lib\/mcubedAr\"/);
  assert.match(pdfRoute, /getInvoice/);

  const runSrc = readFileSync(join(ROOT, "app/lib/mcubedArRun/run.ts"), "utf8");
  assert.match(runSrc, /from \"\.\.\/mcubedAr\"/);
  assert.match(runSrc, /generateDueInvoices\(today, \{ dryRun:/);
  assert.doesNotMatch(runSrc, /periodDates\(/);
  assert.doesNotMatch(runSrc, /TODO\(PR A\)/);
  assert.doesNotMatch(runSrc, /TODO\(backend\)/);
  assert.doesNotMatch(runSrc, /MCUBED_AR_AUTOSEND.: .1./);
});

test("sendClaimedEmail stores curated copy, not provider or SQL text", async function () {
  const memory = createMemoryArStore();
  const seeded = await pendingOpenInvoice(memory);
  const invoice = await seeded.store.findInvoice(seeded.invoiceId);
  const email = await seeded.store.findEmailByInvoice(seeded.invoiceId);
  assert.ok(invoice);
  assert.ok(email);
  const claimed = await seeded.store.claimEmailLog(email!.id);
  assert.ok(claimed);
  const raw =
    'Resend error: invalid API key relation "zz_sentinel_c" does not exist SELECT customerId amount required';
  const result = await sendClaimedEmail({
    store: seeded.store,
    invoice: invoice!,
    email: claimed!,
    env: sendEnv(),
    fetchImpl: async function () {
      return new Response(JSON.stringify({ message: raw }), { status: 500 });
    },
  });
  assert.equal(result.email.status, "failed");
  assert.equal(result.email.error, AR_EMAIL_PUBLIC_ERROR);
  assert.equal(String(result.email.error).indexOf("zz_sentinel_c") < 0, true);
  assert.equal(String(result.email.error).indexOf("invalid API key") < 0, true);
  const stored = await seeded.store.findEmailById(claimed!.id);
  assert.equal(stored && stored.error, AR_EMAIL_PUBLIC_ERROR);
  let written: string | null = null;
  for (let i = 0; i < memory.emailLog.length; i++) {
    if (String(memory.emailLog[i].id) !== claimed!.id) continue;
    written = memory.emailLog[i].error == null ? null : String(memory.emailLog[i].error);
  }
  assert.equal(written, AR_EMAIL_PUBLIC_ERROR);
  assert.equal(String(written).indexOf("zz_sentinel_c") < 0, true);
  assert.equal(String(written).indexOf("invalid API key") < 0, true);
});

