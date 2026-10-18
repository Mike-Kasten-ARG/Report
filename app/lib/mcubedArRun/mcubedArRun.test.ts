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
import { evaluateSendGates } from "./gates";
import { dryRunPayload, runMcubedAr } from "./run";
import { sendInvoiceExplicit } from "./send";
import { createHarnessStore } from "./store";
import {
  HELD_CPO_LABEL,
  MCUBED_AR_CONTACT,
  MCUBED_AR_ISSUER,
  MCUBED_AR_TERMS,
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
    MCUBED_AR_AUTOSEND: "1",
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
  assert.match(cron, /CRON_SECRET/);
  assert.match(cron, /Bearer /);

  const runRoute = readFileSync(join(ROOT, "app/api/admin/ar/run/route.ts"), "utf8");
  const sendRoute = readFileSync(join(ROOT, "app/api/admin/ar/invoices/[id]/send/route.ts"), "utf8");
  const pdfRoute = readFileSync(join(ROOT, "app/api/admin/ar/invoices/[id]/pdf/route.ts"), "utf8");
  assert.match(runRoute, /requireMcubedArAdmin/);
  assert.match(sendRoute, /requireMcubedArAdmin/);
  assert.match(pdfRoute, /requireMcubedArAdmin/);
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
