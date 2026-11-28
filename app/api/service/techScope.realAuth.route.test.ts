import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { D_IDS, resetServicePglite, seedEst3101Catalog, seedEst3101Draft } from "../../lib/service/_d_pglite";
import { setServiceSqlForTests as setASql } from "../../lib/service/db";
import { setServiceSqlForTests as setDSql } from "../../lib/service/dSql";
import { TECH_FORBIDDEN } from "../../lib/service/jobsModel";

type ServiceAuthFail = { ok: false; response: Response };
type ServiceTenantOk = {
  ok: true;
  tenantId: string;
  tenantName: string;
  userId: string;
  username: string;
  isMaster: boolean;
  techId: string | null;
  serviceRole: string;
};

const TECH_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01";
const TECH_B = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02";
const USER_A = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02";
const JOB_A = "cccccccc-cccc-4ccc-8ccc-cccccccccc01";
const EST_A = "dddddddd-dddd-4ddd-8ddd-dddddddddd01";
const OPT_A = "dddddddd-dddd-4ddd-8ddd-dddddddddd02";

const maple = {
  id: D_IDS.tenant,
  tag: "maple",
  name: "Maple Grove Comfort",
};

mock.module(new URL("../../lib/tenant-scope.ts", import.meta.url).href, {
  namedExports: {
    requireApiTenantScope: async function () {
      return {
        ok: true,
        tenant: { tenantSelection: "maple" },
        scope: {
          mode: "single",
          tenants: [maple],
          tenantIds: [D_IDS.tenant],
          tenantTags: ["maple"],
          salesmanByTenant: { maple: null },
          demo: false,
          cacheKey: "tenants=maple",
          primary: maple,
        },
        productExclusions: [],
      };
    },
    requireExplicitTenantForWrite: function () {
      return { ok: true };
    },
    requireSingleTenantScope: function () {
      return { ok: true };
    },
  },
});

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
      SERVICE_SETTINGS_SAVE: "service.settings.save",
    },
  },
});

mock.module(new URL("../../lib/audit/write.ts", import.meta.url).href, {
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
  },
});

type IdHandler = (request: Request, ctx: { params: { id: string } }) => Promise<Response>;

let requireServiceTenant: (request: Request) => Promise<ServiceTenantOk | ServiceAuthFail>;
let setRequireServiceSessionForTests: (
  fn: (() => Promise<{ ok: true; userId: string; username: string; isMaster: boolean } | ServiceAuthFail>) | null
) => void;
let GET_EST: IdHandler;
let LIST_EST: (request: Request) => Promise<Response>;
let LIST_JOBS: (request: Request) => Promise<Response>;
let reportsGET: (request: Request) => Promise<Response>;
let dashboardGET: (request: Request) => Promise<Response>;
let settingsGET: (request: Request) => Promise<Response>;
let settingsPUT: (request: Request) => Promise<Response>;
let techsGET: (request: Request) => Promise<Response>;

before(async function () {
  const auth = await import("../../lib/service/auth.ts");
  requireServiceTenant = auth.requireServiceTenant;
  setRequireServiceSessionForTests = auth.setRequireServiceSessionForTests;
  LIST_EST = (await import("./estimates/route.ts")).GET;
  GET_EST = (await import("./estimates/[id]/route.ts")).GET;
  LIST_JOBS = (await import("./jobs/route.ts")).GET;
  reportsGET = (await import("./reports/route.ts")).GET;
  dashboardGET = (await import("./dashboard/route.ts")).GET;
  const settings = await import("./settings/route.ts");
  settingsGET = settings.GET;
  settingsPUT = settings.PUT;
  techsGET = (await import("./technicians/route.ts")).GET;
});

afterEach(function () {
  setRequireServiceSessionForTests(null);
  setASql(null);
  setDSql(null);
});

function setSql(sql: (q: string, p?: unknown[]) => Promise<Record<string, unknown>[]>) {
  setASql(sql);
  setDSql(sql);
}

function asNonMasterTech() {
  setRequireServiceSessionForTests(async function () {
    return { ok: true, userId: USER_A, username: "tech", isMaster: false };
  });
}

function asMasterLinkedToTech() {
  setRequireServiceSessionForTests(async function () {
    return { ok: true, userId: USER_A, username: "mike", isMaster: true };
  });
}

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

async function jsonStatus(res: Response): Promise<{ status: number; body: Record<string, unknown> }> {
  const body = (await res.json()) as Record<string, unknown>;
  return { status: res.status, body: body };
}

function req(path: string, init?: RequestInit): Request {
  return new Request("http://local.test" + path, init);
}

async function office403(fn: (request: Request) => Promise<Response>, path: string, init?: RequestInit): Promise<void> {
  const res = await jsonStatus(await fn(req(path, init)));
  assert.equal(res.status, 403);
  assert.equal(res.body.error, TECH_FORBIDDEN.manage);
}

test("real requireServiceTenant: non-Master technician is scoped, 404 cross-tech, 403 office-only", async function () {
  const sql = await resetServicePglite();
  setSql(sql);
  await seedTwoTechs(sql);
  asNonMasterTech();

  const actor = await requireServiceTenant(req("/api/service/estimates"));
  assert.equal(actor.ok, true);
  if (!actor.ok) return;
  assert.equal(actor.isMaster, false);
  assert.equal(actor.serviceRole, "technician");
  assert.equal(actor.techId, TECH_A);
  assert.equal(actor.userId, USER_A);

  const own = await jsonStatus(await GET_EST(req("/api/service/estimates/" + EST_A), { params: { id: EST_A } }));
  assert.equal(own.status, 200);

  const cross = await jsonStatus(
    await GET_EST(req("/api/service/estimates/" + D_IDS.estimate), { params: { id: D_IDS.estimate } })
  );
  assert.equal(cross.status, 404);

  const list = await jsonStatus(await LIST_EST(req("/api/service/estimates")));
  assert.equal(list.status, 200);
  const rows = list.body.estimates as Array<{ id: string }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, EST_A);

  await office403(reportsGET, "/api/service/reports");
  await office403(dashboardGET, "/api/service/dashboard");
  await office403(settingsGET, "/api/service/settings");
  await office403(techsGET, "/api/service/technicians");
  const put = await jsonStatus(
    await settingsPUT(
      req("/api/service/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: "{}",
      })
    )
  );
  assert.equal(put.status, 403);
});

async function assertAuth403(path: string): Promise<void> {
  const actor = await requireServiceTenant(req(path));
  assert.equal(actor.ok, false);
  if (actor.ok) return;
  assert.equal(actor.response.status, 403);
}

async function assertRoute403(fn: (request: Request) => Promise<Response>, path: string): Promise<void> {
  const res = await jsonStatus(await fn(req(path)));
  assert.equal(res.status, 403);
}

test("real requireServiceTenant: inactive technician-role row is 403 on jobs and estimates", async function () {
  const sql = await resetServicePglite();
  setSql(sql);
  await seedTwoTechs(sql);
  asNonMasterTech();
  await sql("UPDATE public.service_technicians SET active = false WHERE id = $1::uuid", [TECH_A]);

  await assertAuth403("/api/service/jobs");
  await assertAuth403("/api/service/estimates");
  await assertRoute403(LIST_JOBS, "/api/service/jobs");
  await assertRoute403(LIST_EST, "/api/service/estimates");
  const own = await jsonStatus(await GET_EST(req("/api/service/estimates/" + EST_A), { params: { id: EST_A } }));
  assert.equal(own.status, 403);
});

test("real requireServiceTenant: deleted technician-role row is 403 on jobs and estimates", async function () {
  const sql = await resetServicePglite();
  setSql(sql);
  await seedTwoTechs(sql);
  asNonMasterTech();
  await sql(
    "UPDATE public.service_technicians SET active = true, deleted_at = now() WHERE id = $1::uuid",
    [TECH_A]
  );

  await assertAuth403("/api/service/jobs");
  await assertAuth403("/api/service/estimates");
  await assertRoute403(LIST_JOBS, "/api/service/jobs");
  await assertRoute403(LIST_EST, "/api/service/estimates");
  const own = await jsonStatus(await GET_EST(req("/api/service/estimates/" + EST_A), { params: { id: EST_A } }));
  assert.equal(own.status, 403);
});

test("real requireServiceTenant: technician-role lookup throw is fail-closed", async function () {
  asNonMasterTech();
  setSql(async function (q) {
    if (String(q).indexOf("service_role = 'technician'") >= 0) {
      throw new Error("technician-role lookup failed");
    }
    return [];
  });
  const actor = await requireServiceTenant(req("/api/service/jobs"));
  assert.equal(actor.ok, false);
  if (actor.ok) {
    assert.notEqual(actor.serviceRole, "manager");
    return;
  }
  assert.ok(actor.response.status >= 400);
});

test("real requireServiceTenant: Master linked to a tech row still resolves to manager", async function () {
  const sql = await resetServicePglite();
  setSql(sql);
  await seedTwoTechs(sql);
  asMasterLinkedToTech();

  const actor = await requireServiceTenant(req("/api/service/estimates"));
  assert.equal(actor.ok, true);
  if (!actor.ok) return;
  assert.equal(actor.isMaster, true);
  assert.equal(actor.serviceRole, "manager");
  assert.equal(actor.techId, TECH_A);
  assert.equal(actor.userId, USER_A);

  const cross = await jsonStatus(
    await GET_EST(req("/api/service/estimates/" + D_IDS.estimate), { params: { id: D_IDS.estimate } })
  );
  assert.equal(cross.status, 200);

  const reports = await jsonStatus(await reportsGET(req("/api/service/reports")));
  assert.equal(reports.status, 200);
});
