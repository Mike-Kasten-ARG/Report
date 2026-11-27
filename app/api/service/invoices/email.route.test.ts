import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { D_IDS, presentThenSign, resetServicePglite, seedEst3101Catalog, seedEst3101Draft } from "../../../lib/service/_d_pglite";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_STATUS } from "../../../lib/tenantScopeConstants";
import { setRequireServiceTenantForTests } from "../../../lib/service/dAuth";
import { setServiceSqlForTests } from "../../../lib/service/dSql";
import { setServiceMailerForTests } from "../../../lib/service/serviceMail";
import { createInvoiceFromSoldEstimate } from "../../../lib/service/invoicesStore";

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
    AUDIT_ACTIONS: {},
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

let POST_EMAIL: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let GET_CRON: (request: Request) => Promise<Response>;

before(async function () {
  const email = await import("./[id]/email/route.ts");
  POST_EMAIL = email.POST;
  const cron = await import("../../cron/service-invoice-erp-email/route.ts");
  GET_CRON = cron.GET;
});

afterEach(function () {
  setRequireServiceTenantForTests(null);
  setServiceSqlForTests(null);
  setServiceMailerForTests(null);
});

test("Email invoice is office-only; missing Resend key is 200 not 500", async function () {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const invoice = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  setRequireServiceTenantForTests(async function () {
    return { ...okAuth, serviceRole: "technician", isMaster: false };
  });
  const tech = await POST_EMAIL(
    new Request("http://local.test/api/service/invoices/" + invoice.id + "/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "rosa.alvarez@example.com" }),
    }),
    { params: { id: invoice.id } }
  );
  assert.equal(tech.status, 403);

  setRequireServiceTenantForTests(async function () {
    return okAuth;
  });
  setServiceMailerForTests({
    configured: function () {
      return false;
    },
    send: async function () {
      throw new Error("should not send");
    },
  });
  const unconfigured = await POST_EMAIL(
    new Request("http://local.test/api/service/invoices/" + invoice.id + "/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "rosa.alvarez@example.com" }),
    }),
    { params: { id: invoice.id } }
  );
  assert.equal(unconfigured.status, 200);
  const body = await unconfigured.json();
  assert.equal(body.configured, false);
  assert.equal(body.error, "Email isn't configured.");
});

test("nightly cron is 401 without CRON_SECRET and 200 when email is not configured", async function () {
  const prev = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    const denied = await GET_CRON(new Request("http://local.test/api/cron/service-invoice-erp-email"));
    assert.equal(denied.status, 401);
    process.env.CRON_SECRET = "cron-test-secret";
    setServiceMailerForTests({
      configured: function () {
        return false;
      },
      send: async function () {
        throw new Error("should not send");
      },
    });
    const res = await GET_CRON(
      new Request("http://local.test/api/cron/service-invoice-erp-email", {
        headers: { authorization: "Bearer cron-test-secret" },
      })
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.configured, false);
    assert.equal(body.error, "Email isn't configured.");
    setServiceMailerForTests({
      configured: function () {
        return true;
      },
      send: async function () {
        throw new Error("should not send");
      },
    });
    setServiceSqlForTests(async function () {
      throw new Error("db down");
    });
    const exploded = await GET_CRON(
      new Request("http://local.test/api/cron/service-invoice-erp-email", {
        headers: { authorization: "Bearer cron-test-secret" },
      })
    );
    assert.equal(exploded.status, 500);
    const failed = await exploded.json();
    assert.equal(failed.ok, false);
  } finally {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  }
});

test("pick-one tenant does not 500 the email route", async function () {
  setRequireServiceTenantForTests(async function () {
    return {
      ok: false as const,
      response: NextResponse.json({ error: PICK_ONE_TENANT, code: "PICK_ONE_TENANT" }, { status: PICK_ONE_TENANT_STATUS }),
    };
  });
  const res = await POST_EMAIL(
    new Request("http://local.test/api/service/invoices/" + D_IDS.estimate + "/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "a@b.co" }),
    }),
    { params: { id: D_IDS.estimate } }
  );
  assert.equal(res.status, 400);
});
