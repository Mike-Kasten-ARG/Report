import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { readHandlerResponse, routeRequest } from "../../../lib/auth/salesmanScopeRouteHarness";
import {
  setMcubedArAuthForTests,
  setMcubedArDemoCookieForTests,
} from "../../../lib/mcubedAr/guard";
import { setMcubedArSqlForTests, type ArSql } from "../../../lib/mcubedAr/sql";
import { createMemoryArSql, createMemoryArStore } from "../../../lib/mcubedAr/testHarness";

type SessionUser = {
  userId: string;
  username: string;
  isMaster: boolean;
  forceDemo?: boolean;
  demoMode?: boolean;
  userType?: string;
};

function session(user: SessionUser) {
  return { user: user };
}

const TENANT_ADMIN: SessionUser = {
  userId: "user-tenant-admin",
  username: "admin",
  isMaster: false,
  forceDemo: false,
  demoMode: false,
  userType: "tenant_admin",
};
const SALESMAN: SessionUser = {
  userId: "user-salesman",
  username: "chris",
  isMaster: false,
  forceDemo: false,
  demoMode: false,
  userType: "salesman",
};
const DEMO: SessionUser = {
  userId: "user-demo",
  username: "Demo",
  isMaster: false,
  forceDemo: true,
  demoMode: true,
  userType: "tenant_admin",
};
const MASTER_DEMO: SessionUser = {
  userId: "user-master",
  username: "master",
  isMaster: true,
  forceDemo: false,
  demoMode: true,
};
const MASTER: SessionUser = {
  userId: "user-master",
  username: "master",
  isMaster: true,
  forceDemo: false,
  demoMode: false,
};

function authAs(user: SessionUser, cookie?: string | null) {
  const boxed = session(user);
  setSessionAuthForTests(async function () {
    return boxed;
  });
  setMcubedArAuthForTests(async function () {
    return boxed;
  });
  setMcubedArDemoCookieForTests(cookie);
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
}

afterEach(function () {
  setSessionAuthForTests(null);
  setMcubedArAuthForTests(null);
  setMcubedArDemoCookieForTests(undefined);
  setMcubedArSqlForTests(null);
});

async function getSummary() {
  const { GET } = await import("./summary/route");
  return readHandlerResponse(await GET());
}

async function postBalance() {
  const { POST } = await import("./balance/route");
  return readHandlerResponse(
    await POST(
      routeRequest("/api/admin/ar/balance", "", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ newBalanceCents: 1, note: "n" }),
      })
    )
  );
}

test("POST /balance is 403 for tenant admin, salesman, Demo, and Master-in-Demo", async function () {
  authAs(TENANT_ADMIN);
  assert.equal((await postBalance()).status, 403);
  authAs(SALESMAN);
  assert.equal((await postBalance()).status, 403);
  authAs(DEMO);
  assert.equal((await postBalance()).status, 403);
  authAs(MASTER_DEMO);
  assert.equal((await postBalance()).status, 403);
  authAs(MASTER, "1");
  assert.equal((await postBalance()).status, 403);
});

test("tenant admin, salesman, Demo user, and Master+demo-mode get 403; Master gets 200", async function () {
  authAs(TENANT_ADMIN);
  assert.equal((await getSummary()).status, 403);
  authAs(SALESMAN);
  assert.equal((await getSummary()).status, 403);
  authAs(DEMO);
  assert.equal((await getSummary()).status, 403);
  authAs(MASTER_DEMO);
  assert.equal((await getSummary()).status, 403);
  authAs(MASTER, "1");
  assert.equal((await getSummary()).status, 403);

  authAs(MASTER, "0");
  const ok = await getSummary();
  assert.equal(ok.status, 200);
  assert.equal(typeof (ok.body as { balanceCents?: unknown }).balanceCents, "number");
  assert.ok((ok.body as { openInvoices?: { count?: unknown } }).openInvoices);

  const posted = await postBalance();
  assert.equal(posted.status, 200);
});

function explodingSql(): ArSql {
  const fn = async function () {
    throw new Error("secret db boom");
  };
  return Object.assign(fn, {
    transaction: async function () {
      throw new Error("secret db boom");
    },
  }) as unknown as ArSql;
}

test("B2: send, pdf, and run use generic 500; malformed id is 404", async function () {
  authAs(MASTER, "0");
  const send = await import("./invoices/[id]/send/route");
  const pdf = await import("./invoices/[id]/pdf/route");
  const run = await import("./run/route");

  const badSend = await readHandlerResponse(
    await send.POST(routeRequest("/api/admin/ar/invoices/not-a-uuid/send", "", { method: "POST" }), {
      params: { id: "not-a-uuid" },
    })
  );
  assert.equal(badSend.status, 404);
  assert.deepEqual(badSend.body, { error: "Not found" });

  const badPdf = await readHandlerResponse(
    await pdf.GET(routeRequest("/api/admin/ar/invoices/not-a-uuid/pdf"), { params: { id: "not-a-uuid" } })
  );
  assert.equal(badPdf.status, 404);
  assert.deepEqual(badPdf.body, { error: "Not found" });

  setMcubedArSqlForTests(explodingSql());
  const validId = "11111111-1111-1111-1111-111111111111";
  const boomSend = await readHandlerResponse(
    await send.POST(routeRequest("/api/admin/ar/invoices/" + validId + "/send", "", { method: "POST" }), {
      params: { id: validId },
    })
  );
  assert.equal(boomSend.status, 500);
  assert.deepEqual(boomSend.body, { error: "Request failed" });
  assert.equal(JSON.stringify(boomSend.body).indexOf("secret"), -1);

  const boomPdf = await readHandlerResponse(
    await pdf.GET(routeRequest("/api/admin/ar/invoices/" + validId + "/pdf"), { params: { id: validId } })
  );
  assert.equal(boomPdf.status, 500);
  assert.deepEqual(boomPdf.body, { error: "Request failed" });
  assert.equal(JSON.stringify(boomPdf.body).indexOf("secret"), -1);

  const boomRun = await readHandlerResponse(
    await run.POST(routeRequest("/api/admin/ar/run", "", { method: "POST" }))
  );
  assert.equal(boomRun.status, 500);
  assert.deepEqual(boomRun.body, { error: "Request failed" });
  assert.equal(JSON.stringify(boomRun.body).indexOf("secret"), -1);
});

test("list routes return contract shapes for Master", async function () {
  authAs(MASTER, "0");
  const ledger = await import("./ledger/route");
  const payables = await import("./payables/route");
  const invoices = await import("./invoices/route");
  const templates = await import("./templates/route");
  const tenants = await import("./tenants/route");
  const audit = await import("./balance/audit/route");
  const reads = [
    await readHandlerResponse(await ledger.GET(routeRequest("/api/admin/ar/ledger"))),
    await readHandlerResponse(await payables.GET()),
    await readHandlerResponse(await invoices.GET(routeRequest("/api/admin/ar/invoices"))),
    await readHandlerResponse(await templates.GET()),
    await readHandlerResponse(await tenants.GET()),
    await readHandlerResponse(await audit.GET()),
  ];
  for (let i = 0; i < reads.length; i++) {
    assert.equal(reads[i].status, 200, "route " + i + " status");
    assert.ok(reads[i].body && typeof reads[i].body === "object");
  }
});
