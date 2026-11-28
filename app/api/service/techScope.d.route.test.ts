import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { D_IDS, presentThenSign, resetServicePglite, seedEst3101Catalog, seedEst3101Draft } from "../../lib/service/_d_pglite";
import { setRequireServiceTenantForTests } from "../../lib/service/dAuth";
import { setServiceSqlForTests } from "../../lib/service/dSql";
import { createInvoiceFromSoldEstimate } from "../../lib/service/invoicesStore";

mock.module(new URL("../../lib/demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
  },
});

mock.module(new URL("../../lib/audit/index.ts", import.meta.url).href, {
  namedExports: {
    writeAuditEvent: async function () {
      return;
    },
    auditActorFromTenant: function (tenant: { userId?: string; username?: string; tenantId?: string }) {
      return {
        actorUserId: tenant && tenant.userId,
        actorUsername: tenant && tenant.username,
        tenantId: tenant && tenant.tenantId,
      };
    },
    AUDIT_ACTIONS: {
      SERVICE_ESTIMATE_PRESENT: "service.estimate.present",
      SERVICE_ESTIMATE_SIGN: "service.estimate.sign",
      SERVICE_ESTIMATE_DECLINE: "service.estimate.decline",
      SERVICE_ESTIMATE_REVISE: "service.estimate.revise",
      SERVICE_PAYMENT_RECORD: "service.payment.record",
    },
  },
});

const TECH_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01";
const TECH_B = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02";
const USER_A = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02";
const JOB_A = "cccccccc-cccc-4ccc-8ccc-cccccccccc01";
const EST_A = "dddddddd-dddd-4ddd-8ddd-dddddddddd01";
const OPT_A = "dddddddd-dddd-4ddd-8ddd-dddddddddd02";

const officeAuth = {
  ok: true as const,
  tenantId: D_IDS.tenant,
  username: "dana",
  userId: "11111111-1111-1111-1111-111111111111",
  techId: null as string | null,
  serviceRole: "dispatcher" as const,
  isMaster: true,
  tenantName: "Maple Grove Comfort",
};

function techAuth(userId: string, techId: string) {
  return {
    ok: true as const,
    tenantId: D_IDS.tenant,
    username: "tech",
    userId: userId,
    techId: techId,
    serviceRole: "technician" as const,
    isMaster: false,
    tenantName: "Maple Grove Comfort",
  };
}

type IdHandler = (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
type OptionHandler = (request: Request, ctx: { params: { id: string; optionId: string } }) => Promise<Response>;
type LineHandler = (request: Request, ctx: { params: { id: string; lineId: string } }) => Promise<Response>;

let LIST_EST: (request: Request) => Promise<Response>;
let POST_EST: (request: Request) => Promise<Response>;
let GET_EST: IdHandler;
let PATCH_EST: IdHandler;
let POST_PRESENT: IdHandler;
let POST_SIGN: IdHandler;
let POST_DECLINE: IdHandler;
let POST_REVISE: IdHandler;
let POST_QUICK: (request: Request) => Promise<Response>;
let POST_OPTION: IdHandler;
let PATCH_OPTION: OptionHandler;
let DELETE_OPTION: OptionHandler;
let POST_LINE: OptionHandler;
let PATCH_LINE: LineHandler;
let DELETE_LINE: LineHandler;
let PUT_PARTS: LineHandler;
let LIST_INV: (request: Request) => Promise<Response>;
let POST_INV: (request: Request) => Promise<Response>;
let GET_INV: IdHandler;
let POST_EMAIL: IdHandler;
let GET_PAY: (request: Request) => Promise<Response>;
let POST_PAY: (request: Request) => Promise<Response>;

before(async function () {
  const list = await import("./estimates/route.ts");
  LIST_EST = list.GET;
  POST_EST = list.POST;
  const one = await import("./estimates/[id]/route.ts");
  GET_EST = one.GET;
  PATCH_EST = one.PATCH;
  POST_PRESENT = (await import("./estimates/[id]/present/route.ts")).POST;
  POST_SIGN = (await import("./estimates/[id]/sign/route.ts")).POST;
  POST_DECLINE = (await import("./estimates/[id]/decline/route.ts")).POST;
  POST_REVISE = (await import("./estimates/[id]/revise/route.ts")).POST;
  POST_QUICK = (await import("./estimates/quick-add/route.ts")).POST;
  POST_OPTION = (await import("./estimates/[id]/options/route.ts")).POST;
  const opt = await import("./estimates/[id]/options/[optionId]/route.ts");
  PATCH_OPTION = opt.PATCH;
  DELETE_OPTION = opt.DELETE;
  POST_LINE = (await import("./estimates/[id]/options/[optionId]/lines/route.ts")).POST;
  const line = await import("./estimates/[id]/lines/[lineId]/route.ts");
  PATCH_LINE = line.PATCH;
  DELETE_LINE = line.DELETE;
  PUT_PARTS = (await import("./estimates/[id]/lines/[lineId]/parts/route.ts")).PUT;
  const inv = await import("./invoices/route.ts");
  LIST_INV = inv.GET;
  POST_INV = inv.POST;
  GET_INV = (await import("./invoices/[id]/route.ts")).GET;
  POST_EMAIL = (await import("./invoices/[id]/email/route.ts")).POST;
  const pay = await import("./payments/route.ts");
  GET_PAY = pay.GET;
  POST_PAY = pay.POST;
});

afterEach(function () {
  setRequireServiceTenantForTests(null);
  setServiceSqlForTests(null);
});

async function seedTwoTechs(sql: (q: string, p?: unknown[]) => Promise<unknown[]>) {
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await sql(
    "INSERT INTO public.service_technicians (id, tenant_id, name, user_id, service_role, active) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, 'technician', true), ($5::uuid, $6::uuid, $7, $8::uuid, 'technician', true)",
    [TECH_A, D_IDS.tenant, "Tech A", USER_A, TECH_B, D_IDS.tenant, "Tech B", USER_B]
  );
  await sql("UPDATE public.service_jobs SET technician_id = $2::uuid WHERE id = $1::uuid", [D_IDS.job, TECH_B]);
  await sql(
    "INSERT INTO public.service_jobs (id, tenant_id, number, customer_id, location_id, job_type, summary, status, technician_id) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6, $7, $8, $9::uuid)",
    [JOB_A, D_IDS.tenant, 2001, D_IDS.customer, D_IDS.location, "Repair", "Tech A job", "scheduled", TECH_A]
  );
  await sql(
    "INSERT INTO public.service_estimates (id, tenant_id, number, job_id, name, status) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6)",
    [EST_A, D_IDS.tenant, 3200, JOB_A, "A draft", "draft"]
  );
  await sql(
    "INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name, discount_pct, sort_order) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6)",
    [OPT_A, D_IDS.tenant, EST_A, "Good", 0, 0]
  );
}

function asTechA() {
  setRequireServiceTenantForTests(async function () {
    return techAuth(USER_A, TECH_A);
  });
}

function asOffice() {
  setRequireServiceTenantForTests(async function () {
    return officeAuth;
  });
}

async function jsonStatus(res: Response): Promise<{ status: number; body: Record<string, unknown> }> {
  const body = (await res.json()) as Record<string, unknown>;
  return { status: res.status, body: body };
}

type SqlFn = (q: string, p?: unknown[]) => Promise<Record<string, unknown>[]>;

function asText(value: unknown): string {
  return value == null ? "" : String(value);
}

function snapRows(rows: Record<string, unknown>[], keys: string[]): Array<Record<string, string>> {
  return rows.map(function (row) {
    const out: Record<string, string> = {};
    for (let i = 0; i < keys.length; i++) out[keys[i]] = asText(row[keys[i]]);
    return out;
  });
}

/** Count + status/total snapshot of tech B's job. A 404 that still wrote must fail this. */
async function snapJobB(sql: SqlFn) {
  const jobParams = [D_IDS.tenant, D_IDS.job];
  const estimates = snapRows(
    await sql(
      "SELECT e.id, e.status, e.name, e.number FROM public.service_estimates e WHERE e.tenant_id = $1::uuid AND e.job_id = $2::uuid AND e.deleted_at IS NULL ORDER BY e.id",
      jobParams
    ),
    ["id", "status", "name", "number"]
  );
  const options = snapRows(
    await sql(
      "SELECT o.id, o.estimate_id, o.name, o.discount_pct FROM public.service_estimate_options o\n JOIN public.service_estimates e ON e.id = o.estimate_id AND e.tenant_id = o.tenant_id\n WHERE e.tenant_id = $1::uuid AND e.job_id = $2::uuid AND e.deleted_at IS NULL ORDER BY o.id",
      jobParams
    ),
    ["id", "estimate_id", "name", "discount_pct"]
  );
  const lines = snapRows(
    await sql(
      "SELECT l.id, l.option_id, l.qty FROM public.service_estimate_lines l\n JOIN public.service_estimate_options o ON o.id = l.option_id AND o.tenant_id = l.tenant_id\n JOIN public.service_estimates e ON e.id = o.estimate_id AND e.tenant_id = l.tenant_id\n WHERE e.tenant_id = $1::uuid AND e.job_id = $2::uuid AND e.deleted_at IS NULL ORDER BY l.id",
      jobParams
    ),
    ["id", "option_id", "qty"]
  );
  const invoices = snapRows(
    await sql(
      "SELECT i.id, i.status, i.total, i.paid_total FROM public.service_invoices i WHERE i.tenant_id = $1::uuid AND i.job_id = $2::uuid AND i.voided_at IS NULL ORDER BY i.id",
      jobParams
    ),
    ["id", "status", "total", "paid_total"]
  );
  const payments = snapRows(
    await sql(
      "SELECT p.id, p.amount FROM public.service_payments p\n JOIN public.service_invoices i ON i.id = p.invoice_id AND i.tenant_id = p.tenant_id\n WHERE i.tenant_id = $1::uuid AND i.job_id = $2::uuid ORDER BY p.id",
      jobParams
    ),
    ["id", "amount"]
  );
  return {
    estimateCount: estimates.length,
    optionCount: options.length,
    lineCount: lines.length,
    invoiceCount: invoices.length,
    paymentCount: payments.length,
    estimates: estimates,
    options: options,
    lines: lines,
    invoices: invoices,
    payments: payments,
  };
}

async function estimateSeq(sql: SqlFn): Promise<string> {
  const rows = await sql(
    "SELECT next_value FROM public.service_sequences WHERE tenant_id = $1::uuid AND kind = $2 LIMIT 1",
    [D_IDS.tenant, "estimate"]
  );
  return asText(rows[0] && rows[0].next_value);
}

test("tech A gets 404 on every estimate, invoice and payment action for tech B's job", async function () {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedTwoTechs(sql);
  asTechA();
  const before = await snapJobB(sql);
  const b = { params: { id: D_IDS.estimate } };
  const opt = { params: { id: D_IDS.estimate, optionId: D_IDS.optionRepair } };
  const line = { params: { id: D_IDS.estimate, lineId: D_IDS.lineDiag } };

  const getEst = await jsonStatus(await GET_EST(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), b));
  assert.equal(getEst.status, 404, "GET estimate");

  const patchEst = await jsonStatus(
    await PATCH_EST(
      new Request("http://local.test/api/service/estimates/" + D_IDS.estimate, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Nope" }),
      }),
      b
    )
  );
  assert.equal(patchEst.status, 404, "PATCH estimate");

  const present = await jsonStatus(
    await POST_PRESENT(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/present", { method: "POST" }), b)
  );
  assert.equal(present.status, 404, "present");

  const sign = await jsonStatus(
    await POST_SIGN(
      new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/sign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ optionId: D_IDS.optionRepair, signedBy: "X", agreed: true, expectedTotal: 1, snappedAt: "2026-01-01T00:00:00.000Z" }),
      }),
      b
    )
  );
  assert.equal(sign.status, 404, "sign");

  const decline = await jsonStatus(
    await POST_DECLINE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/decline", { method: "POST" }), b)
  );
  assert.equal(decline.status, 404, "decline");

  const revise = await jsonStatus(
    await POST_REVISE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/revise", { method: "POST" }), b)
  );
  assert.equal(revise.status, 404, "revise");
  assert.deepEqual(await snapJobB(sql), before, "present/sign/decline/revise must not write tech B rows");

  const create = await jsonStatus(
    await POST_EST(
      new Request("http://local.test/api/service/estimates", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: D_IDS.job, name: "Stolen" }),
      })
    )
  );
  assert.equal(create.status, 404, "create estimate");
  assert.deepEqual(await snapJobB(sql), before, "createEstimate must not insert on tech B's job");

  const quick = await jsonStatus(
    await POST_QUICK(
      new Request("http://local.test/api/service/estimates/quick-add", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: D_IDS.job, installedEquipmentId: D_IDS.equipE1, mode: "repair" }),
      })
    )
  );
  assert.equal(quick.status, 404, "quick-add");

  const addOpt = await jsonStatus(
    await POST_OPTION(
      new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/options", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
      b
    )
  );
  assert.equal(addOpt.status, 404, "add option");

  const patchOpt = await jsonStatus(
    await PATCH_OPTION(
      new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/options/" + D_IDS.optionRepair, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Nope" }),
      }),
      opt
    )
  );
  assert.equal(patchOpt.status, 404, "patch option");

  const delOpt = await jsonStatus(
    await DELETE_OPTION(
      new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/options/" + D_IDS.optionRepair, { method: "DELETE" }),
      opt
    )
  );
  assert.equal(delOpt.status, 404, "delete option");

  const addLine = await jsonStatus(
    await POST_LINE(
      new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/options/" + D_IDS.optionRepair + "/lines", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "service", serviceId: D_IDS.svcDiag, qty: 1 }),
      }),
      opt
    )
  );
  assert.equal(addLine.status, 404, "add line");

  const patchLine = await jsonStatus(
    await PATCH_LINE(
      new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/lines/" + D_IDS.lineDiag, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ qty: 2 }),
      }),
      line
    )
  );
  assert.equal(patchLine.status, 404, "patch line");

  const delLine = await jsonStatus(
    await DELETE_LINE(
      new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/lines/" + D_IDS.lineDiag, { method: "DELETE" }),
      line
    )
  );
  assert.equal(delLine.status, 404, "delete line");

  const parts = await jsonStatus(
    await PUT_PARTS(
      new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/lines/" + D_IDS.lineRepairAsm + "/parts", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ parts: {} }),
      }),
      { params: { id: D_IDS.estimate, lineId: D_IDS.lineRepairAsm } }
    )
  );
  assert.equal(parts.status, 404, "set line parts");
  assert.deepEqual(await snapJobB(sql), before, "option/line writes must not change tech B rows");

  asOffice();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const created = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate, createdBy: "dana" });
  const afterInvoice = await snapJobB(sql);
  asTechA();

  const postInv = await jsonStatus(
    await POST_INV(
      new Request("http://local.test/api/service/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ estimateId: D_IDS.estimate }),
      })
    )
  );
  assert.equal(postInv.status, 404, "create invoice");

  const getInv = await jsonStatus(
    await GET_INV(new Request("http://local.test/api/service/invoices/" + created.invoice.id), {
      params: { id: created.invoice.id },
    })
  );
  assert.equal(getInv.status, 404, "GET invoice");

  const email = await jsonStatus(
    await POST_EMAIL(
      new Request("http://local.test/api/service/invoices/" + created.invoice.id + "/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to: "rosa.alvarez@example.com" }),
      }),
      { params: { id: created.invoice.id } }
    )
  );
  assert.equal(email.status, 404, "email invoice");

  const listPay = await jsonStatus(
    await GET_PAY(new Request("http://local.test/api/service/payments?invoiceId=" + created.invoice.id))
  );
  assert.equal(listPay.status, 404, "list payments");

  const pay = await jsonStatus(
    await POST_PAY(
      new Request("http://local.test/api/service/payments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ invoiceId: created.invoice.id, amount: 10, method: "cash" }),
      })
    )
  );
  assert.equal(pay.status, 404, "create payment");
  assert.deepEqual(await snapJobB(sql), afterInvoice, "invoice/payment actions must not write tech B rows");
});

test("cross-tech createEstimate does not advance the next estimate number", async function () {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedTwoTechs(sql);
  asTechA();
  const seqBefore = await estimateSeq(sql);
  const before = await snapJobB(sql);
  const create = await jsonStatus(
    await POST_EST(
      new Request("http://local.test/api/service/estimates", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: D_IDS.job, name: "Stolen" }),
      })
    )
  );
  assert.equal(create.status, 404);
  assert.equal(await estimateSeq(sql), seqBefore);
  assert.deepEqual(await snapJobB(sql), before);
  const extra = await sql("SELECT id FROM public.service_estimates WHERE tenant_id = $1::uuid AND job_id = $2::uuid AND id <> $3::uuid", [
    D_IDS.tenant,
    D_IDS.job,
    D_IDS.estimate,
  ]);
  assert.equal(extra.length, 0);
});

test("list endpoints return only tech A's rows; office still gets everything", async function () {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedTwoTechs(sql);

  asTechA();
  const techList = await jsonStatus(await LIST_EST(new Request("http://local.test/api/service/estimates")));
  assert.equal(techList.status, 200);
  const techRows = techList.body.estimates as Array<{ id: string }>;
  assert.equal(techRows.length, 1);
  assert.equal(techRows[0].id, EST_A);

  const techJobB = await jsonStatus(
    await LIST_EST(new Request("http://local.test/api/service/estimates?jobId=" + D_IDS.job))
  );
  assert.equal(techJobB.status, 200);
  assert.equal((techJobB.body.estimates as unknown[]).length, 0);

  const ownGet = await jsonStatus(
    await GET_EST(new Request("http://local.test/api/service/estimates/" + EST_A), { params: { id: EST_A } })
  );
  assert.equal(ownGet.status, 200);

  asOffice();
  const officeList = await jsonStatus(await LIST_EST(new Request("http://local.test/api/service/estimates")));
  assert.equal(officeList.status, 200);
  const officeRows = officeList.body.estimates as Array<{ id: string }>;
  assert.equal(officeRows.length, 2);
  const ids = officeRows
    .map(function (r) {
      return r.id;
    })
    .sort();
  assert.deepEqual(ids, [EST_A, D_IDS.estimate].sort());

  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const created = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate, createdBy: "dana" });

  asTechA();
  const techInv = await jsonStatus(await LIST_INV(new Request("http://local.test/api/service/invoices")));
  assert.equal(techInv.status, 200);
  assert.equal((techInv.body.invoices as unknown[]).length, 0);

  asOffice();
  const officeInv = await jsonStatus(await LIST_INV(new Request("http://local.test/api/service/invoices")));
  assert.equal(officeInv.status, 200);
  assert.equal((officeInv.body.invoices as Array<{ id: string }>).length, 1);
  assert.equal((officeInv.body.invoices as Array<{ id: string }>)[0].id, created.invoice.id);

  const officePay = await jsonStatus(
    await GET_PAY(new Request("http://local.test/api/service/payments?invoiceId=" + created.invoice.id))
  );
  assert.equal(officePay.status, 200);
  assert.ok(Array.isArray(officePay.body.payments));
});

test("inactive technician-role row 404s own jobs and empties lists", async function () {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedTwoTechs(sql);
  asTechA();
  await sql("UPDATE public.service_technicians SET active = false WHERE id = $1::uuid", [TECH_A]);
  const own = await jsonStatus(await GET_EST(new Request("http://local.test/api/service/estimates/" + EST_A), { params: { id: EST_A } }));
  assert.equal(own.status, 404);
  const list = await jsonStatus(await LIST_EST(new Request("http://local.test/api/service/estimates")));
  assert.equal(list.status, 200);
  assert.equal((list.body.estimates as unknown[]).length, 0);
});

test("soft-deleted technician-role row 404s own jobs and empties lists", async function () {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedTwoTechs(sql);
  asTechA();
  await sql("UPDATE public.service_technicians SET deleted_at = now() WHERE id = $1::uuid", [TECH_A]);
  const own = await jsonStatus(await GET_EST(new Request("http://local.test/api/service/estimates/" + EST_A), { params: { id: EST_A } }));
  assert.equal(own.status, 404);
  const list = await jsonStatus(await LIST_EST(new Request("http://local.test/api/service/estimates")));
  assert.equal(list.status, 200);
  assert.equal((list.body.estimates as unknown[]).length, 0);
});
