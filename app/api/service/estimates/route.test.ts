import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { D_IDS, openServicePglite, seedEst3101Catalog, seedEst3101Draft } from "../../../lib/service/_d_pglite";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_STATUS } from "../../../lib/tenantScopeConstants";
import { setRequireServiceTenantForTests } from "../../../lib/service/dAuth";
import { setServiceSqlForTests } from "../../../lib/service/dSql";

mock.module(new URL("../../../lib/demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
  },
});

mock.module(new URL("../../../lib/audit/index.ts", import.meta.url).href, {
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

const okAuth = {
  ok: true as const,
  tenantId: D_IDS.tenant,
  username: "dana",
  userId: "11111111-1111-1111-1111-111111111111",
  techId: null as string | null,
  serviceRole: "dispatcher" as const,
  isMaster: true,
  tenantName: "Maple Grove Comfort",
};

function pickOne() {
  return {
    ok: false as const,
    response: NextResponse.json({ error: PICK_ONE_TENANT, code: "PICK_ONE_TENANT" }, { status: PICK_ONE_TENANT_STATUS }),
  };
}

let GET: (request: Request) => Promise<Response>;
let POST_PRESENT: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let POST_SIGN: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let POST_PAY: (request: Request) => Promise<Response>;
let POST_INV: (request: Request) => Promise<Response>;
let POST_REVISE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;

before(async function () {
  const list = await import("./route.ts");
  GET = list.GET;
  const present = await import("./[id]/present/route.ts");
  POST_PRESENT = present.POST;
  const sign = await import("./[id]/sign/route.ts");
  POST_SIGN = sign.POST;
  const pay = await import("../payments/route.ts");
  POST_PAY = pay.POST;
  const inv = await import("../invoices/route.ts");
  POST_INV = inv.POST;
  const revise = await import("./[id]/revise/route.ts");
  POST_REVISE = revise.POST;
});

afterEach(function () {
  setRequireServiceTenantForTests(null);
  setServiceSqlForTests(null);
});

test("combined / All scope returns 400 Pick one tenant", async function () {
  setRequireServiceTenantForTests(async function () {
    return pickOne();
  });
  const res = await GET(new Request("http://local.test/api/service/estimates"));
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, PICK_ONE_TENANT);
});

test("present snapshots prices; sign stores IP; invoice uses snapshot", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  setRequireServiceTenantForTests(async function () {
    return okAuth;
  });
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  const presented = await POST_PRESENT(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/present", { method: "POST" }), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(presented.status, 200);
  const presentedBody = await presented.json();
  assert.equal(presentedBody.estimate.status, "presented");
  await sql("UPDATE public.service_parts SET price = price + 800 WHERE tenant_id = $1::uuid", [D_IDS.tenant]);
  const signed = await POST_SIGN(
    new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/sign", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
      body: JSON.stringify({
        optionId: D_IDS.optionRepair,
        signedBy: "Rosa Alvarez",
        agreed: true,
        expectedTotal: presentedBody.estimate.options.find(function (o: { id: string }) {
          return o.id === D_IDS.optionRepair;
        }).totals.total,
        snappedAt: presentedBody.estimate.options.find(function (o: { id: string }) {
          return o.id === D_IDS.optionRepair;
        }).snappedAt,
      }),
    }),
    { params: { id: D_IDS.estimate } }
  );
  assert.equal(signed.status, 200);
  const signedBody = await signed.json();
  assert.equal(signedBody.estimate.status, "sold");
  assert.equal(signedBody.estimate.signatureIp, "203.0.113.9");
  const invoiced = await POST_INV(
    new Request("http://local.test/api/service/invoices", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ estimateId: D_IDS.estimate }),
    })
  );
  assert.equal(invoiced.status, 200);
  const invBody = await invoiced.json();
  assert.equal(invBody.existing, false);
  assert.equal(Math.round(invBody.invoice.total * 100) / 100, 1323.55);
  const invoicedAgain = await POST_INV(
    new Request("http://local.test/api/service/invoices", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ estimateId: D_IDS.estimate }),
    })
  );
  assert.equal(invoicedAgain.status, 200);
  const againBody = await invoicedAgain.json();
  assert.equal(againBody.existing, true);
  assert.equal(againBody.invoice.id, invBody.invoice.id);
  const paid = await POST_PAY(
    new Request("http://local.test/api/service/payments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ invoiceId: invBody.invoice.id, amount: 323.55, method: "cash" }),
    })
  );
  assert.equal(paid.status, 200);
  const payBody = await paid.json();
  assert.equal(payBody.invoice.status, "partial");
});

test("N2: Revise is office-only; technicians get 403", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  setRequireServiceTenantForTests(async function () {
    return { ...okAuth, serviceRole: "dispatcher", isMaster: true };
  });
  const presented = await POST_PRESENT(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/present", { method: "POST" }), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(presented.status, 200);
  setRequireServiceTenantForTests(async function () {
    return { ...okAuth, serviceRole: "technician", isMaster: false };
  });
  const tech = await POST_REVISE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/revise", { method: "POST" }), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(tech.status, 403);
  const techBody = await tech.json();
  assert.equal(techBody.error, "This action is for the office.");
  setRequireServiceTenantForTests(async function () {
    return { ...okAuth, serviceRole: "dispatcher", isMaster: true };
  });
  const office = await POST_REVISE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/revise", { method: "POST" }), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(office.status, 200);
});
