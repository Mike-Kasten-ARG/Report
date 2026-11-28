import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import type { ServiceSql } from "./db";
import { startOverrunsDayEnd, startPastDayEndMessage, zonedHourToInstant } from "./dispatch";
import { reassignLockedMessage, type JobActor } from "./jobsModel";
import {
  DB_MAX_DURATION_HOURS,
  DURATION_HOURS_RANGE_ERROR,
  SAVED_DURATION_INVALID_ERROR,
  assertDurationHoursInDbRange,
  assignJob,
  createJob,
  getJobDetail,
  listJobEvents,
  listJobs,
  loadBoard,
  loadFormOptions,
  loadMyDay,
  setJobStatus,
  spillInOverlapsDayStart,
  updateJob,
} from "./jobsStore";

const here = dirname(fileURLToPath(import.meta.url));
const SQL = readFileSync(join(here, "owner-setup.sql"), "utf8");
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const U1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const office: JobActor = {
  username: "office",
  userId: U1,
  techId: null,
  serviceRole: "manager",
  isMaster: true,
};

function pgliteSql(db: { query: (q: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): ServiceSql {
  return async function (q, p) {
    const res = await db.query(q, p || []);
    return res.rows as Record<string, unknown>[];
  };
}

async function setup() {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(
    "CREATE ROLE authenticator; CREATE TABLE public.tenants (id uuid PRIMARY KEY, name text, deleted_at timestamptz);"
  );
  await db.query("INSERT INTO public.tenants (id, name) VALUES ($1, 'One'), ($2, 'Two')", [T1, T2]);
  await db.exec(SQL);
  const sql = pgliteSql(db);
  return { db, sql };
}

async function seedTenant(
  sql: ServiceSql,
  tenantId: string,
  names: { customer: string; tech: string; techUser?: string | null }
) {
  const cust = await sql(
    "INSERT INTO public.service_customers (tenant_id, name) VALUES ($1::uuid, $2) RETURNING id",
    [tenantId, names.customer]
  );
  const loc = await sql(
    "INSERT INTO public.service_locations (tenant_id, customer_id, address, city) VALUES ($1::uuid, $2::uuid, '1 Main', 'Town') RETURNING id",
    [tenantId, cust[0].id]
  );
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, initials, trade, user_id, service_role, active) VALUES ($1::uuid, $2, 'TA', 'HVAC', $3::uuid, 'technician', true) RETURNING id",
    [tenantId, names.tech, names.techUser || null]
  );
  return { customerId: String(cust[0].id), locationId: String(loc[0].id), techId: String(tech[0].id) };
}

test("PGlite: tenant B never sees tenant A's jobs", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const b = await seedTenant(sql, T2, { customer: "Customer 2", tech: "Tech B" });
  const created = await createJob(
    T1,
    {
      customerId: a.customerId,
      locationId: a.locationId,
      jobType: "Repair",
      summary: "Leak",
      technicianId: a.techId,
      date: "2026-11-27",
      startHour: 8,
    },
    office,
    sql
  );
  const listB = await listJobs(T2, {}, sql);
  assert.equal(listB.jobs.length, 0);
  const detailB = await getJobDetail(T2, created.job.job.id, {}, sql);
  assert.equal(detailB, null);
  const boardB = await loadBoard(T2, "2026-11-27", sql);
  assert.equal(boardB.jobs.length, 0);
  const eventsB = await listJobEvents(T2, created.job.job.id, {}, sql).catch(function (e: unknown) {
    return e;
  });
  assert.ok(eventsB);
  await createJob(
    T2,
    { customerId: b.customerId, locationId: b.locationId, jobType: "Repair" },
    office,
    sql
  );
  const listA = await listJobs(T1, {}, sql);
  assert.equal(listA.jobs.length, 1);
  const myDayB = await loadMyDay(T2, { date: "2026-11-27", tech: b.techId, actor: office }, sql);
  assert.equal(myDayB.jobs.length, 0);
  await db.close();
});

test("PGlite: location must belong to the customer and to the tenant", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const b = await seedTenant(sql, T2, { customer: "Customer 2", tech: "Tech B" });
  await assert.rejects(
    createJob(T1, { customerId: a.customerId, locationId: b.locationId, jobType: "Repair" }, office, sql)
  );
  await assert.rejects(
    createJob(T1, { customerId: b.customerId, locationId: a.locationId, jobType: "Repair" }, office, sql)
  );
  await db.close();
});

test("PGlite: numbering increments per tenant", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const b = await seedTenant(sql, T2, { customer: "Customer 2", tech: "Tech B" });
  const a1 = await createJob(T1, { customerId: a.customerId, locationId: a.locationId, jobType: "Repair" }, office, sql);
  const a2 = await createJob(T1, { customerId: a.customerId, locationId: a.locationId, jobType: "Install" }, office, sql);
  const b1 = await createJob(T2, { customerId: b.customerId, locationId: b.locationId, jobType: "Repair" }, office, sql);
  assert.equal(a1.job.job.number, 1001);
  assert.equal(a2.job.job.number, 1002);
  assert.equal(b1.job.job.number, 1001);
  await db.close();
});

test("PGlite: assign writes assign event; status writes status:<to> with actor", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair" },
    office,
    sql
  );
  const jobId = created.job.job.id;
  await assignJob(T1, jobId, { technicianId: a.techId, date: "2026-11-27", startHour: 9 }, office, sql);
  await setJobStatus(T1, jobId, "dispatched", office, {}, sql);
  const events = await listJobEvents(T1, jobId, {}, sql);
  const kinds = events.events.map(function (e) {
    return e.event;
  });
  assert.ok(kinds.indexOf("create") >= 0);
  assert.ok(kinds.indexOf("assign") >= 0);
  assert.ok(kinds.indexOf("status:dispatched") >= 0);
  assert.equal(events.events[0].actor, "office");
  await db.close();
});

test("PGlite: soft-deleted jobs are hidden", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 8 },
    office,
    sql
  );
  await sql("UPDATE public.service_jobs SET deleted_at = now() WHERE id = $1::uuid AND tenant_id = $2::uuid", [
    created.job.job.id,
    T1,
  ]);
  const listed = await listJobs(T1, {}, sql);
  assert.equal(listed.jobs.length, 0);
  assert.equal(await getJobDetail(T1, created.job.job.id, {}, sql), null);
  const board = await loadBoard(T1, "2026-11-27", sql);
  assert.equal(board.jobs.length, 0);
  await db.close();
});

test("PGlite: board returns only that local date's jobs (NY midnight edge)", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const early = zonedHourToInstant("2026-11-27", 0.5, "America/New_York");
  const late = zonedHourToInstant("2026-11-27", 23.5, "America/New_York");
  const nextDay = zonedHourToInstant("2026-11-28", 0.5, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1001, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 1)",
    [T1, a.customerId, a.locationId, a.techId, early.toISOString()]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1002, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 1)",
    [T1, a.customerId, a.locationId, a.techId, late.toISOString()]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1003, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 1)",
    [T1, a.customerId, a.locationId, a.techId, nextDay.toISOString()]
  );
  const board = await loadBoard(T1, "2026-11-27", sql);
  const numbers = board.jobs.map(function (j) {
    return j.number;
  }).sort();
  assert.deepEqual(numbers, [1001, 1002]);
  const next = await loadBoard(T1, "2026-11-28", sql);
  assert.deepEqual(
    next.jobs.map(function (j) {
      return j.number;
    }),
    [1003]
  );
  await db.close();
});

test("PGlite: technician scope returns only own jobs", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A", techUser: U1 });
  const other = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, active) VALUES ($1::uuid, 'Tech B', true) RETURNING id",
    [T1]
  );
  const otherId = String(other[0].id);
  const mine = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 8 },
    office,
    sql
  );
  await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: otherId, date: "2026-11-27", startHour: 10 },
    office,
    sql
  );
  const listed = await listJobs(T1, { techId: a.techId }, sql);
  assert.equal(listed.jobs.length, 1);
  assert.equal(listed.jobs[0].id, mine.job.job.id);
  const hidden = await getJobDetail(
    T1,
    (await listJobs(T1, {}, sql)).jobs.filter(function (j) {
      return j.id !== mine.job.job.id;
    })[0].id,
    { techId: a.techId },
    sql
  );
  assert.equal(hidden, null);
  const techActor: JobActor = {
    username: "tech",
    userId: U1,
    techId: a.techId,
    serviceRole: "technician",
    isMaster: false,
  };
  const day = await loadMyDay(T1, { date: "2026-11-27", actor: techActor }, sql);
  assert.equal(day.jobs.length, 1);
  await assert.rejects(
    createJob(T1, { customerId: a.customerId, locationId: a.locationId, jobType: "Repair" }, techActor, sql)
  );
  await db.close();
});

function clientStatus(e: unknown): number {
  if (e && typeof e === "object" && "status" in e) return Number((e as { status: number }).status);
  throw e;
}

async function expectStatus(promise: Promise<unknown>, status: number) {
  try {
    await promise;
    assert.fail("expected status " + status);
  } catch (e) {
    assert.equal(clientStatus(e), status);
  }
}

type HookBox = { fn: ((q: string) => Promise<void>) | null };

function hookedSql(
  db: { query: (q: string, p?: unknown[]) => Promise<{ rows: unknown[] }> },
  hook: HookBox
): ServiceSql {
  return async function (q, p) {
    if (hook.fn) await hook.fn(q);
    const res = await db.query(q, p || []);
    return res.rows as Record<string, unknown>[];
  };
}

async function eventCount(db: { query: (q: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }, jobId: string) {
  const res = await db.query("SELECT count(*)::int AS n FROM public.service_job_events WHERE job_id = $1", [jobId]);
  return Number((res.rows[0] as { n: number }).n);
}

async function expectReject(
  promise: Promise<unknown>,
  status: number,
  message?: string
): Promise<unknown> {
  try {
    await promise;
    assert.fail("expected status " + status);
  } catch (e) {
    assert.equal(clientStatus(e), status);
    if (message) assert.equal((e as { message: string }).message, message);
    return e;
  }
}

test("PGlite MF1: assign(null) on done and invoiced returns 409 and keeps status", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 8 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  await setJobStatus(T1, jobId, "dispatched", office, {}, sql);
  await setJobStatus(T1, jobId, "working", office, {}, sql);
  await setJobStatus(T1, jobId, "done", office, {}, sql);
  await expectStatus(assignJob(T1, jobId, { technicianId: null }, office, sql), 409);
  const afterDone = await getJobDetail(T1, jobId, {}, sql);
  assert.ok(afterDone);
  assert.equal(afterDone && afterDone.job.status, "done");
  assert.ok(afterDone && afterDone.job.completedAt);

  const invoiced = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 10 },
    office,
    sql
  );
  await sql("UPDATE public.service_jobs SET status = 'invoiced' WHERE id = $1::uuid AND tenant_id = $2::uuid", [
    invoiced.job.job.id,
    T1,
  ]);
  await expectStatus(assignJob(T1, invoiced.job.job.id, { technicianId: null }, office, sql), 409);
  const afterInv = await getJobDetail(T1, invoiced.job.job.id, {}, sql);
  assert.equal(afterInv && afterInv.job.status, "invoiced");
  await db.close();
});

test("PGlite MF2: concurrent done and canceled from working is one ok and one 409", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 8 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  await setJobStatus(T1, jobId, "dispatched", office, {}, sql);
  await setJobStatus(T1, jobId, "working", office, {}, sql);
  const settled = await Promise.allSettled([
    setJobStatus(T1, jobId, "done", office, {}, sql),
    setJobStatus(T1, jobId, "canceled", office, { reason: "race" }, sql),
  ]);
  const oks = settled.filter(function (r) {
    return r.status === "fulfilled";
  });
  const fails = settled.filter(function (r) {
    return r.status === "rejected";
  });
  assert.equal(oks.length, 1);
  assert.equal(fails.length, 1);
  assert.equal(clientStatus((fails[0] as PromiseRejectedResult).reason), 409);
  const detail = await getJobDetail(T1, jobId, {}, sql);
  assert.ok(detail);
  const events = await listJobEvents(T1, jobId, {}, sql);
  const fromWorking = events.events.filter(function (e) {
    return e.fromValue === "working" && (e.event === "status:done" || e.event === "status:canceled");
  });
  assert.equal(fromWorking.length, 1);
  if (detail && detail.job.status === "done") {
    assert.ok(detail.job.completedAt);
  }
  await db.close();
});

test("PGlite MF3: technician form-options hides the customer roster", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A", techUser: U1 });
  await sql("UPDATE public.service_customers SET phone = '555-0100' WHERE id = $1::uuid", [a.customerId]);
  const techActor: JobActor = {
    username: "tech",
    userId: U1,
    techId: a.techId,
    serviceRole: "technician",
    isMaster: false,
  };
  const techOpts = await loadFormOptions(T1, techActor, sql);
  assert.equal(techOpts.customers.length, 0);
  assert.equal(JSON.stringify(techOpts).indexOf("555-0100") < 0, true);
  assert.equal(techOpts.technicians.length, 1);
  assert.equal(techOpts.technicians[0].id, a.techId);
  const officeOpts = await loadFormOptions(T1, office, sql);
  assert.ok(officeOpts.customers.length >= 1);
  await db.close();
});

test("PGlite MF4 M13: technician setJobStatus on another tech's job is 404", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A", techUser: U1 });
  const other = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, active) VALUES ($1::uuid, 'Tech B', true) RETURNING id",
    [T1]
  );
  const otherJob = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: String(other[0].id), date: "2026-11-27", startHour: 10 },
    office,
    sql
  );
  const techActor: JobActor = {
    username: "tech",
    userId: U1,
    techId: a.techId,
    serviceRole: "technician",
    isMaster: false,
  };
  await expectStatus(setJobStatus(T1, otherJob.job.job.id, "dispatched", techActor, {}, sql), 404);
  await db.close();
});

test("PGlite MF4 M6: technician cannot cancel or reopen", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A", techUser: U1 });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 8 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  await setJobStatus(T1, jobId, "dispatched", office, {}, sql);
  await setJobStatus(T1, jobId, "working", office, {}, sql);
  const techActor: JobActor = {
    username: "tech",
    userId: U1,
    techId: a.techId,
    serviceRole: "technician",
    isMaster: false,
  };
  await expectStatus(setJobStatus(T1, jobId, "canceled", techActor, { reason: "nope" }, sql), 403);
  await setJobStatus(T1, jobId, "canceled", office, { reason: "office cancel" }, sql);
  await expectStatus(setJobStatus(T1, jobId, "unassigned", techActor, {}, sql), 403);
  await db.close();
});

test("PGlite MF4 M12: technician My Day cannot pick another tech", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A", techUser: U1 });
  const other = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, active) VALUES ($1::uuid, 'Tech B', true) RETURNING id",
    [T1]
  );
  await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 8 },
    office,
    sql
  );
  await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: String(other[0].id), date: "2026-11-27", startHour: 10 },
    office,
    sql
  );
  const techActor: JobActor = {
    username: "tech",
    userId: U1,
    techId: a.techId,
    serviceRole: "technician",
    isMaster: false,
  };
  await expectStatus(loadMyDay(T1, { date: "2026-11-27", tech: String(other[0].id), actor: techActor }, sql), 403);
  const own = await loadMyDay(T1, { date: "2026-11-27", actor: techActor }, sql);
  assert.equal(own.jobs.length, 1);
  assert.equal(own.technician && own.technician.id, a.techId);
  await db.close();
});

test("PGlite MF4 M3b: store-level assignJob rejects technicians", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A", techUser: U1 });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair" },
    office,
    sql
  );
  const techActor: JobActor = {
    username: "tech",
    userId: U1,
    techId: a.techId,
    serviceRole: "technician",
    isMaster: false,
  };
  await expectStatus(assignJob(T1, created.job.job.id, { technicianId: a.techId, date: "2026-11-27", startHour: 9 }, techActor, sql), 403);
  await db.close();
});

test("PGlite N2: assign rejects out-of-range startHour", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair" },
    office,
    sql
  );
  await expectStatus(
    assignJob(T1, created.job.job.id, { technicianId: a.techId, date: "2026-11-27", startHour: 99 }, office, sql),
    400
  );
  await expectStatus(
    assignJob(T1, created.job.job.id, { technicianId: a.techId, date: "2026-02-31", startHour: 9 }, office, sql),
    400
  );
  await db.close();
});

test("PGlite N3: My Day tech=nope is 400 for office", async function () {
  const { db, sql } = await setup();
  await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  await expectStatus(loadMyDay(T1, { date: "2026-11-27", tech: "nope", actor: office }, sql), 400);
  await db.close();
});

test("PGlite N4: board flags a cross-midnight overlap", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const late = zonedHourToInstant("2026-11-27", 22, "America/New_York");
  const early = zonedHourToInstant("2026-11-28", 1, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1001, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 4)",
    [T1, a.customerId, a.locationId, a.techId, late.toISOString()]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1002, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 2)",
    [T1, a.customerId, a.locationId, a.techId, early.toISOString()]
  );
  const board = await loadBoard(T1, "2026-11-27", sql);
  assert.equal(board.jobs.length, 1);
  assert.equal(board.jobs[0].number, 1001);
  assert.ok(board.overlaps.length >= 1);
  await db.close();
});

test("PGlite N6: invalid timezone in settings does not 500", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  await sql("INSERT INTO public.service_settings (tenant_id, timezone) VALUES ($1::uuid, 'Not/AZone')", [T1]);
  const board = await loadBoard(T1, "2026-11-27", sql);
  assert.equal(board.timezone, "America/New_York");
  await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 8 },
    office,
    sql
  );
  const day = await loadMyDay(T1, { date: "2026-11-27", tech: a.techId, actor: office }, sql);
  assert.equal(day.timezone, "America/New_York");
  await db.close();
});

test("PGlite N5: spring DST board places 0:30 and 23:30 on that local day", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const early = zonedHourToInstant("2026-03-08", 0.5, "America/New_York");
  const late = zonedHourToInstant("2026-03-08", 23.5, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1001, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 1)",
    [T1, a.customerId, a.locationId, a.techId, early.toISOString()]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1002, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 1)",
    [T1, a.customerId, a.locationId, a.techId, late.toISOString()]
  );
  const board = await loadBoard(T1, "2026-03-08", sql);
  assert.deepEqual(
    board.jobs.map(function (j) {
      return j.number;
    }).sort(),
    [1001, 1002]
  );
  await db.close();
});

test("PGlite N7: canceled jobs are omitted from the board", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const start = zonedHourToInstant("2026-11-27", 9, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1001, $2::uuid, $3::uuid, 'canceled', $4::uuid, $5::timestamptz, 2)",
    [T1, a.customerId, a.locationId, a.techId, start.toISOString()]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1002, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 2)",
    [T1, a.customerId, a.locationId, a.techId, start.toISOString()]
  );
  const board = await loadBoard(T1, "2026-11-27", sql);
  assert.deepEqual(
    board.jobs.map(function (j) {
      return j.number;
    }),
    [1002]
  );
  await db.close();
});

test("PGlite N8: edit event records field names; reopen clears canceled_reason", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 8 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  await updateJob(T1, jobId, { summary: "New summary", priority: "High" }, office, sql);
  const events = await listJobEvents(T1, jobId, {}, sql);
  const edit = events.events.filter(function (e) {
    return e.event === "edit";
  })[0];
  assert.ok(edit);
  assert.match(String(edit && edit.note), /summary/);
  assert.match(String(edit && edit.note), /priority/);
  await setJobStatus(T1, jobId, "canceled", office, { reason: "no parts" }, sql);
  const canceled = await getJobDetail(T1, jobId, {}, sql);
  assert.equal(canceled && canceled.job.canceledReason, "no parts");
  await setJobStatus(T1, jobId, "unassigned", office, {}, sql);
  const reopened = await getJobDetail(T1, jobId, {}, sql);
  assert.equal(reopened && reopened.job.status, "unassigned");
  assert.equal(reopened && reopened.job.canceledReason, null);
  await db.close();
});

test("PGlite: unassigned board list is newest job number first", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  await createJob(T1, { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", summary: "Later" }, office, sql);
  await createJob(T1, { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", summary: "Earlier" }, office, sql);
  const board = await loadBoard(T1, "2026-11-27", sql);
  assert.deepEqual(
    board.unassigned.map(function (j) {
      return j.number;
    }),
    [1002, 1001]
  );
  await db.close();
});

test("PGlite D-MF1 N2: tech status CTE 404s if technician_id changed under us", async function () {
  const { db } = await setup();
  const hook: HookBox = { fn: null };
  const sql = hookedSql(db, hook);
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A", techUser: U1 });
  const other = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, active) VALUES ($1::uuid, 'Tech B', true) RETURNING id",
    [T1]
  );
  const otherId = String(other[0].id);
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 9 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  const techActor: JobActor = {
    username: "tech",
    userId: U1,
    techId: a.techId,
    serviceRole: "technician",
    isMaster: false,
  };
  const before = await eventCount(db, jobId);
  hook.fn = async function (q) {
    if (q.indexOf("WITH u AS (UPDATE public.service_jobs j SET status") === 0) {
      hook.fn = null;
      await db.query("UPDATE public.service_jobs SET technician_id = $2 WHERE id = $1", [jobId, otherId]);
    }
  };
  await expectReject(setJobStatus(T1, jobId, "dispatched", techActor, {}, sql), 404);
  const row = await getJobDetail(T1, jobId, {}, sql);
  assert.equal(row && row.job.status, "scheduled");
  assert.equal(row && row.job.technicianId, otherId);
  assert.equal(await eventCount(db, jobId), before);
  await db.close();
});

test("PGlite D-MF1 N3: assign CTE 409s if status changed under us", async function () {
  const { db } = await setup();
  const hook: HookBox = { fn: null };
  const sql = hookedSql(db, hook);
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const other = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, active) VALUES ($1::uuid, 'Tech B', true) RETURNING id",
    [T1]
  );
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 9 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  const before = await eventCount(db, jobId);
  hook.fn = async function (q) {
    if (q.indexOf("WITH u AS (UPDATE public.service_jobs j SET technician_id") === 0) {
      hook.fn = null;
      await db.query("UPDATE public.service_jobs SET status = 'working' WHERE id = $1", [jobId]);
    }
  };
  await expectReject(
    assignJob(T1, jobId, { technicianId: String(other[0].id) }, office, sql),
    409,
    "Couldn't update the job."
  );
  const row = await getJobDetail(T1, jobId, {}, sql);
  assert.equal(row && row.job.status, "working");
  assert.equal(row && row.job.technicianId, a.techId);
  assert.equal(await eventCount(db, jobId), before);
  await db.close();
});

test("PGlite D-MF1 N4: assign CTE 409s if technician_id changed under us", async function () {
  const { db } = await setup();
  const hook: HookBox = { fn: null };
  const sql = hookedSql(db, hook);
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const other = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, active) VALUES ($1::uuid, 'Tech B', true) RETURNING id",
    [T1]
  );
  const otherId = String(other[0].id);
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 9 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  const before = await eventCount(db, jobId);
  hook.fn = async function (q) {
    if (q.indexOf("WITH u AS (UPDATE public.service_jobs j SET technician_id") === 0) {
      hook.fn = null;
      await db.query("UPDATE public.service_jobs SET technician_id = $2 WHERE id = $1", [jobId, otherId]);
    }
  };
  await expectReject(assignJob(T1, jobId, { technicianId: otherId, startHour: 10 }, office, sql), 409);
  const row = await getJobDetail(T1, jobId, {}, sql);
  assert.equal(row && row.job.technicianId, otherId);
  assert.equal(await eventCount(db, jobId), before);
  await db.close();
});

test("PGlite D-MF1 N5: assign CTE 409s if scheduled_start changed under us", async function () {
  const { db } = await setup();
  const hook: HookBox = { fn: null };
  const sql = hookedSql(db, hook);
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const other = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, active) VALUES ($1::uuid, 'Tech B', true) RETURNING id",
    [T1]
  );
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 9 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  const beforeStart = created.job.job.scheduledStart;
  const before = await eventCount(db, jobId);
  hook.fn = async function (q) {
    if (q.indexOf("WITH u AS (UPDATE public.service_jobs j SET technician_id") === 0) {
      hook.fn = null;
      await db.query("UPDATE public.service_jobs SET scheduled_start = scheduled_start + interval '1 hour' WHERE id = $1", [jobId]);
    }
  };
  await expectReject(assignJob(T1, jobId, { technicianId: String(other[0].id) }, office, sql), 409);
  const row = await getJobDetail(T1, jobId, {}, sql);
  assert.equal(row && row.job.technicianId, a.techId);
  assert.ok(row && row.job.scheduledStart && beforeStart && row.job.scheduledStart !== beforeStart);
  assert.equal(await eventCount(db, jobId), before);
  await db.close();
});

test("PGlite D-MF1 N6b: store canReassign 409s before the assign CTE", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 9 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  await db.query("UPDATE public.service_jobs SET status = 'done' WHERE id = $1", [jobId]);
  const before = await eventCount(db, jobId);
  await expectReject(assignJob(T1, jobId, { technicianId: null }, office, sql), 409, reassignLockedMessage("done"));
  const row = await getJobDetail(T1, jobId, {}, sql);
  assert.equal(row && row.job.status, "done");
  assert.equal(row && row.job.technicianId, a.techId);
  assert.equal(await eventCount(db, jobId), before);
  await db.close();
});

test("PGlite D-MF1 N6b: store canReassign 409s when status is done under the CTE", async function () {
  const { db } = await setup();
  const hook: HookBox = { fn: null };
  const sql = hookedSql(db, hook);
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 9 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  const before = await eventCount(db, jobId);
  hook.fn = async function (q) {
    if (q.indexOf("WITH u AS (UPDATE public.service_jobs j SET technician_id") === 0) {
      hook.fn = null;
      await db.query("UPDATE public.service_jobs SET status = 'done' WHERE id = $1", [jobId]);
    }
  };
  await expectReject(assignJob(T1, jobId, { technicianId: null }, office, sql), 409, reassignLockedMessage("done"));
  const row = await getJobDetail(T1, jobId, {}, sql);
  assert.equal(row && row.job.status, "done");
  assert.equal(await eventCount(db, jobId), before);
  await db.close();
});

test("PGlite D-N1: reschedule from/to values are ISO strings", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-12-04", startHour: 9 },
    office,
    sql
  );
  const fromIso = created.job.job.scheduledStart;
  const assigned = await assignJob(T1, created.job.job.id, { technicianId: a.techId, startHour: 10 }, office, sql);
  const events = await listJobEvents(T1, created.job.job.id, {}, sql);
  const reschedule = events.events.filter(function (e) {
    return e.event === "reschedule";
  })[0];
  assert.ok(reschedule);
  assert.equal(reschedule.fromValue, fromIso);
  assert.equal(reschedule.toValue, assigned.job.job.scheduledStart);
  assert.match(String(reschedule.fromValue), /T/);
  assert.match(String(reschedule.toValue), /Z$/);
  await db.close();
});

test("PGlite D-N2: same-statement events list newest first with a stable tiebreak", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-11-27", startHour: 9 },
    office,
    sql
  );
  const events = await listJobEvents(T1, created.job.job.id, {}, sql);
  assert.deepEqual(
    events.events.map(function (e) {
      return e.event;
    }),
    ["status:scheduled", "assign", "create"]
  );
  await db.close();
});

test("PGlite D-N3: overlap uses actual start+duration, not a fixed ±8h window", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const long = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-12-09", startHour: 11, durationHours: 8 },
    office,
    sql
  );
  const lateStart = zonedHourToInstant("2026-12-09", 15.5, "America/New_York");
  await db.query("UPDATE public.service_jobs SET duration_hours = 12, scheduled_start = $2::timestamptz WHERE id = $1", [
    long.job.job.id,
    lateStart.toISOString(),
  ]);
  const next = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-12-10", startHour: 2, durationHours: 1 },
    office,
    sql
  );
  assert.ok(next.overlaps.length >= 1);
  assert.equal(next.overlaps[0].number, long.job.job.number);
  const board = await loadBoard(T1, "2026-12-10", sql);
  assert.equal(board.jobs.length, 1);
  assert.equal(board.jobs[0].id, next.job.job.id);
  assert.ok(board.overlaps.length >= 1);
  await db.close();
});

test("PGlite D-N4: board overlaps require at least one job on the displayed day", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const first = zonedHourToInstant("2026-12-09", 20, "America/New_York");
  const second = zonedHourToInstant("2026-12-09", 22, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1001, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 8)",
    [T1, a.customerId, a.locationId, a.techId, first.toISOString()]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1002, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 6)",
    [T1, a.customerId, a.locationId, a.techId, second.toISOString()]
  );
  const board = await loadBoard(T1, "2026-12-10", sql);
  assert.equal(board.jobs.length, 0);
  assert.equal(board.overlaps.length, 0);
  assert.equal(board.spillIns.length, 2);
  assert.equal(board.technicians[0].bookedHours, 0);
  await db.close();
});

test("PGlite: board jobs query lower-bounds scheduled_start to the day window", async function () {
  const { db } = await setup();
  const queries: string[] = [];
  const sql: ServiceSql = async function (q, p) {
    queries.push(q);
    const res = await db.query(q, p || []);
    return res.rows as Record<string, unknown>[];
  };
  await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  await loadBoard(T1, "2026-11-27", sql);
  const dayQuery = queries.filter(function (q) {
    return (
      q.indexOf("j.technician_id IS NOT NULL") >= 0 &&
      q.indexOf("j.scheduled_start >= $2::timestamptz AND j.scheduled_start < $3::timestamptz") >= 0 &&
      q.indexOf("NOT (") < 0
    );
  })[0];
  assert.ok(dayQuery, "expected assigned board day-window query");
  assert.equal(dayQuery.indexOf("OR EXISTS"), -1);
  assert.ok(dayQuery.indexOf("j.scheduled_start >= $2::timestamptz AND j.scheduled_start < $3::timestamptz") >= 0);
  assert.ok(dayQuery.indexOf("j.scheduled_start + (j.duration_hours * interval '1 hour') > $2::timestamptz") >= 0);
  await db.close();
});

test("jobsStore duration guard allows 24 and rejects 0, 24.01, and non-finite values", function () {
  assert.equal(assertDurationHoursInDbRange(24), 24);
  assert.equal(assertDurationHoursInDbRange(8), 8);
  assert.equal(assertDurationHoursInDbRange("24"), 24);
  const bad = [0, 24.01, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, "", null, undefined];
  for (let i = 0; i < bad.length; i++) {
    try {
      assertDurationHoursInDbRange(bad[i]);
      assert.fail("expected reject for " + String(bad[i]));
    } catch (e) {
      if (e instanceof assert.AssertionError) throw e;
      assert.equal(clientStatus(e), 400);
      assert.equal((e as { publicMessage?: string }).publicMessage || (e as Error).message, DURATION_HOURS_RANGE_ERROR);
    }
  }
  const src = readFileSync(join(here, "jobsStore.ts"), "utf8");
  assert.match(src, /assertDurationHoursInDbRange\(rawBody\.durationHours\)/);
  assert.match(src, /assertDurationHoursInDbRange\(value\.durationHours\)/);
  assert.match(src, /assertDurationHoursInDbRange\(patch\.durationHours\)/);
  assert.match(src, /assertSavedJobDurationHours\(num\(existing\.duration_hours\)\)/);
});

test("M16: listJobs customer INNER JOIN ON includes tenant predicate", function () {
  const src = readFileSync(join(here, "jobsStore.ts"), "utf8");
  const start = src.indexOf("export async function listJobs");
  const end = src.indexOf("export async function", start + "export async function".length);
  const fn = src.slice(start, end < 0 ? src.length : end);
  assert.match(
    fn,
    /INNER JOIN public\.service_customers c ON c\.id = j\.customer_id AND "\s*\+\s*serviceTenantSql\("c", "\$1"\)/
  );
});

test("PGlite: board day query tenant predicate hides another tenant's same-tech same-day job", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const start = zonedHourToInstant("2026-11-27", 9, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1001, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 2)",
    [T1, a.customerId, a.locationId, a.techId, start.toISOString()]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 2001, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 2)",
    [T2, a.customerId, a.locationId, a.techId, start.toISOString()]
  );
  const board = await loadBoard(T1, "2026-11-27", sql);
  assert.deepEqual(
    board.jobs.map(function (j) {
      return j.number;
    }),
    [1001]
  );
  assert.equal(
    board.jobs.some(function (j) {
      return j.number === 2001;
    }),
    false
  );
  await db.close();
});

test("PGlite M16: listJobs does not leak another tenant's customer name for the same id", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Alice Alpha", tech: "Tech A" });
  await db.exec("ALTER TABLE public.service_customers DROP CONSTRAINT service_customers_pkey CASCADE");
  await sql(
    "INSERT INTO public.service_customers (id, tenant_id, name) VALUES ($1::uuid, $2::uuid, 'Tenant B Leak')",
    [a.customerId, T2]
  );
  await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", summary: "M16" },
    office,
    sql
  );
  const listed = await listJobs(T1, {}, sql);
  assert.equal(listed.jobs.length, 1);
  assert.equal(listed.jobs[0].customerName, "Alice Alpha");
  assert.equal(
    listed.jobs.some(function (j) {
      return j.customerName === "Tenant B Leak";
    }),
    false
  );
  await db.close();
});

test("PGlite: overlap and companion queries use the fixed duration-CHECK lookback", async function () {
  const { db } = await setup();
  const queries: string[] = [];
  const sql: ServiceSql = async function (q, p) {
    queries.push(q);
    const res = await db.query(q, p || []);
    return res.rows as Record<string, unknown>[];
  };
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", technicianId: a.techId, date: "2026-12-09", startHour: 9, durationHours: 2 },
    office,
    sql
  );
  await loadBoard(T1, "2026-12-09", sql);
  assert.equal(DB_MAX_DURATION_HOURS, 24);
  const overlapQuery = queries.filter(function (q) {
    return q.indexOf("FROM public.service_jobs j WHERE") >= 0 && q.indexOf("j.technician_id = $2::uuid") >= 0;
  })[0];
  assert.ok(overlapQuery, "expected overlapsForJob query");
  assert.ok(overlapQuery.indexOf("j.scheduled_start >= $3::timestamptz - interval '24 hours'") >= 0);
  assert.ok(overlapQuery.indexOf("j.scheduled_start + (j.duration_hours * interval '1 hour') > $3::timestamptz") >= 0);
  const companionQuery = queries.filter(function (q) {
    return q.indexOf("j.technician_id IS NOT NULL") >= 0 && q.indexOf("NOT (") >= 0;
  })[0];
  assert.ok(companionQuery, "expected board companion query");
  assert.ok(
    companionQuery.indexOf(
      "j.scheduled_start >= $2::timestamptz - interval '24 hours' AND j.scheduled_start < $3::timestamptz + interval '24 hours'"
    ) >= 0
  );
  const spillQuery = queries.filter(function (q) {
    return (
      q.indexOf("j.technician_id IS NOT NULL") >= 0 &&
      q.indexOf("j.scheduled_start < $2::timestamptz") >= 0 &&
      q.indexOf("NOT (") < 0 &&
      q.indexOf("interval '24 hours'") >= 0 &&
      q.indexOf("$3::timestamptz") < 0
    );
  })[0];
  assert.ok(spillQuery, "expected board spill-in query");
  assert.ok(spillQuery.indexOf("j.scheduled_start >= $2::timestamptz - interval '24 hours'") >= 0);
  assert.ok(spillQuery.indexOf("j.scheduled_start + (j.duration_hours * interval '1 hour') > $2::timestamptz") >= 0);
  await db.close();
});

test("PGlite: 24h job spilling in from the previous day is still a board companion", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const dayStart = zonedHourToInstant("2026-12-10", 0, "America/New_York");
  const spill = new Date(dayStart.getTime() - 23.5 * 3600 * 1000);
  const inDay = zonedHourToInstant("2026-12-10", 0.25, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1001, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 24)",
    [T1, a.customerId, a.locationId, a.techId, spill.toISOString()]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1002, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 1)",
    [T1, a.customerId, a.locationId, a.techId, inDay.toISOString()]
  );
  const board = await loadBoard(T1, "2026-12-10", sql);
  assert.equal(board.jobs.length, 1);
  assert.equal(board.overlaps.length, 1);
  assert.equal(board.spillIns.length, 1);
  assert.equal(board.spillIns[0].number, 1001);
  assert.equal(board.technicians[0].bookedHours, 1);
  await db.close();
});

test("PGlite: cross-midnight tail is a spill-in on D+1, gone on D+2, and not booked", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Alvarez HVAC", tech: "Tech A" });
  const late = zonedHourToInstant("2026-11-26", 22, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours, summary) VALUES ($1::uuid, 1060, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 4, 'After-hours leak')",
    [T1, a.customerId, a.locationId, a.techId, late.toISOString()]
  );
  const day1 = await loadBoard(T1, "2026-11-26", sql);
  assert.equal(day1.jobs.length, 1);
  assert.equal(day1.spillIns.length, 0);
  assert.equal(day1.technicians[0].bookedHours, 4);

  const day2 = await loadBoard(T1, "2026-11-27", sql);
  assert.equal(day2.jobs.length, 0);
  assert.equal(day2.spillIns.length, 1);
  assert.equal(day2.spillIns[0].number, 1060);
  assert.equal(day2.technicians[0].bookedHours, 0);
  assert.equal(day2.overlaps.length, 0);

  const day3 = await loadBoard(T1, "2026-11-28", sql);
  assert.equal(day3.jobs.length, 0);
  assert.equal(day3.spillIns.length, 0);

  const endsMidnight = zonedHourToInstant("2026-11-26", 22, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1061, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 2)",
    [T1, a.customerId, a.locationId, a.techId, endsMidnight.toISOString()]
  );
  const exact = await loadBoard(T1, "2026-11-27", sql);
  assert.equal(
    exact.spillIns.filter(function (j) {
      return j.number === 1061;
    }).length,
    0
  );
  await db.close();
});

test("PGlite: lookback cap excludes a 24h job that ended before D 00:00", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const dayStart = zonedHourToInstant("2026-11-28", 0, "America/New_York");
  const tooOld = new Date(dayStart.getTime() - 25 * 3600 * 1000);
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1099, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 24)",
    [T1, a.customerId, a.locationId, a.techId, tooOld.toISOString()]
  );
  const board = await loadBoard(T1, "2026-11-28", sql);
  assert.equal(board.jobs.length, 0);
  assert.equal(board.spillIns.length, 0);
  await db.close();
});

test("PGlite: duration CHECK rejects 0, -1, and 24.01 and allows 24", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const start = zonedHourToInstant("2026-11-27", 8, "America/New_York");
  const insert = function (n: number, hours: number) {
    return sql(
      "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, $2, $3::uuid, $4::uuid, 'scheduled', $5::uuid, $6::timestamptz, $7) RETURNING id",
      [T1, n, a.customerId, a.locationId, a.techId, start.toISOString(), hours]
    );
  };
  await assert.rejects(insert(1001, 0));
  await assert.rejects(insert(1002, -1));
  await assert.rejects(insert(1003, 24.01));
  const ok = await insert(1004, 24);
  assert.equal(ok.length, 1);
  const board = await loadBoard(T1, "2026-11-27", sql);
  assert.equal(board.jobs.length, 1);
  assert.equal(board.jobs[0].durationHours, 24);
  await db.close();
});

test("PGlite: create and update reject duration 0, 24.01, and NaN; 8 and 24-on-row are ok", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const base = { customerId: a.customerId, locationId: a.locationId, jobType: "Repair" as const };

  async function expectDurationError(promise: Promise<unknown>) {
    try {
      await promise;
      assert.fail("expected duration reject");
    } catch (e) {
      assert.equal(clientStatus(e), 400);
      assert.equal((e as { publicMessage?: string }).publicMessage || (e as Error).message, DURATION_HOURS_RANGE_ERROR);
    }
  }

  await expectDurationError(createJob(T1, { ...base, durationHours: 0 }, office, sql));
  await expectDurationError(createJob(T1, { ...base, durationHours: 24.01 }, office, sql));
  await expectDurationError(createJob(T1, { ...base, durationHours: Number.NaN }, office, sql));

  const created = await createJob(T1, { ...base, durationHours: 8 }, office, sql);
  assert.equal(created.job.job.durationHours, 8);

  await expectDurationError(updateJob(T1, created.job.job.id, { durationHours: 0 }, office, sql));
  await expectDurationError(updateJob(T1, created.job.job.id, { durationHours: 24.01 }, office, sql));
  await expectDurationError(updateJob(T1, created.job.job.id, { durationHours: Number.NaN }, office, sql));
  const updated = await updateJob(T1, created.job.job.id, { durationHours: 8 }, office, sql);
  assert.equal(updated.job.job.durationHours, 8);

  await sql("UPDATE public.service_jobs SET duration_hours = 24 WHERE id = $1::uuid", [created.job.job.id]);
  const assigned = await assignJob(
    T1,
    created.job.job.id,
    { technicianId: a.techId, date: "2026-11-27", startHour: 22 },
    office,
    sql
  );
  assert.equal(assigned.job.job.durationHours, 24);
  await db.close();
});

test("PGlite: a job starting or ending exactly at D 00:00 is not a spill-in", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const day = "2026-12-05";
  const dayStart = zonedHourToInstant(day, 0, "America/New_York");
  const dayStartMs = dayStart.getTime();
  const endsAtMidnight = zonedHourToInstant("2026-12-04", 22, "America/New_York");
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1201, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 2)",
    [T1, a.customerId, a.locationId, a.techId, dayStart.toISOString()]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, status, technician_id, scheduled_start, duration_hours) VALUES ($1::uuid, 1202, $2::uuid, $3::uuid, 'scheduled', $4::uuid, $5::timestamptz, 2)",
    [T1, a.customerId, a.locationId, a.techId, endsAtMidnight.toISOString()]
  );

  assert.equal(spillInOverlapsDayStart(dayStartMs, 2, dayStartMs), false);
  assert.equal(spillInOverlapsDayStart(endsAtMidnight.getTime(), 2, dayStartMs), false);

  const queries: string[] = [];
  const wrapped: ServiceSql = async function (q, p) {
    queries.push(q);
    return sql(q, p);
  };
  const board = await loadBoard(T1, day, wrapped);
  assert.equal(
    board.spillIns.filter(function (j) {
      return j.number === 1201 || j.number === 1202;
    }).length,
    0
  );
  assert.equal(board.jobs.filter(function (j) { return j.number === 1201; }).length, 1);
  const spillQuery = queries.filter(function (q) {
    return (
      q.indexOf("j.technician_id IS NOT NULL") >= 0 &&
      q.indexOf("j.scheduled_start < $2::timestamptz") >= 0 &&
      q.indexOf("NOT (") < 0 &&
      q.indexOf("interval '24 hours'") >= 0 &&
      q.indexOf("$3::timestamptz") < 0
    );
  })[0];
  assert.ok(spillQuery, "expected spill-in query");
  assert.ok(spillQuery.indexOf("j.scheduled_start < $2::timestamptz") >= 0);
  assert.equal(spillQuery.indexOf("j.scheduled_start <= $2::timestamptz"), -1);
  assert.ok(spillQuery.indexOf("j.scheduled_start + (j.duration_hours * interval '1 hour') > $2::timestamptz") >= 0);
  assert.equal(spillQuery.indexOf("j.scheduled_start + (j.duration_hours * interval '1 hour') >= $2::timestamptz"), -1);

  const storeSrc = readFileSync(join(here, "jobsStore.ts"), "utf8");
  assert.match(storeSrc, /scheduledStartMs < dayStartMs && scheduledStartMs \+ durationHours \* 3600 \* 1000 > dayStartMs/);
  assert.doesNotMatch(storeSrc, /scheduledStartMs <= dayStartMs/);
  assert.doesNotMatch(storeSrc, /durationHours \* 3600 \* 1000 >= dayStartMs/);
  await db.close();
});

test("startOverrunsDayEnd matches the inclusive last-start rule", function () {
  assert.equal(startOverrunsDayEnd(17, 2, 19), false);
  assert.equal(startOverrunsDayEnd(18, 2, 19), true);
  assert.equal(startOverrunsDayEnd(17.5, 1.5, 19), false);
  assert.equal(startOverrunsDayEnd(18, 1.5, 19), true);
  assert.equal(startOverrunsDayEnd(17, 2, 19) === (17 + 2 > 19), true);
  const src = readFileSync(join(here, "dispatch.ts"), "utf8");
  assert.match(src, /return startHour \+ durationHours > dayEndHour;/);
  assert.doesNotMatch(src, /return startHour \+ durationHours >= dayEndHour;/);
  assert.match(
    startPastDayEndMessage(2, 19),
    /This job would run past the end of the day \(7 PM\)\. Pick a start at or before 5 PM\./
  );
});

test("PGlite: assignJob day-end cap accepts 17:00/17:30 and rejects 18:00 for a 2h job", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", durationHours: 2 },
    office,
    sql
  );
  const jobId = created.job.job.id;
  const ok17 = await assignJob(
    T1,
    jobId,
    { technicianId: a.techId, date: "2026-11-27", startHour: 17 },
    office,
    sql
  );
  assert.equal(ok17.job.job.technicianId, a.techId);
  await expectReject(
    assignJob(T1, jobId, { technicianId: a.techId, date: "2026-11-27", startHour: 18 }, office, sql),
    400,
    startPastDayEndMessage(2, 19)
  );
  await sql("UPDATE public.service_jobs SET duration_hours = 1.5 WHERE id = $1::uuid", [jobId]);
  const ok1730 = await assignJob(
    T1,
    jobId,
    { technicianId: a.techId, date: "2026-11-27", startHour: 17.5 },
    office,
    sql
  );
  assert.ok(ok1730.job.job.scheduledStart);

  const overnight = await createJob(
    T1,
    {
      customerId: a.customerId,
      locationId: a.locationId,
      jobType: "Repair",
      technicianId: a.techId,
      date: "2026-11-27",
      startHour: 22,
      durationHours: 4,
    },
    office,
    sql
  );
  assert.equal(overnight.job.job.durationHours, 4);
  const moved = await assignJob(T1, overnight.job.job.id, { technicianId: a.techId }, office, sql);
  assert.ok(moved.job.job.scheduledStart);
  await db.close();
});

test("PGlite: day-end cap is tenant-scoped to each tenant's dayEnd", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const b = await seedTenant(sql, T2, { customer: "Customer 2", tech: "Tech B" });
  await sql(
    "INSERT INTO public.service_settings (tenant_id, day_end_hour, timezone) VALUES ($1::uuid, 18, 'America/New_York')",
    [T2]
  );
  const jobA = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", durationHours: 2 },
    office,
    sql
  );
  const jobB = await createJob(
    T2,
    { customerId: b.customerId, locationId: b.locationId, jobType: "Repair", durationHours: 2 },
    office,
    sql
  );
  const t1At17 = await assignJob(
    T1,
    jobA.job.job.id,
    { technicianId: a.techId, date: "2026-11-27", startHour: 17 },
    office,
    sql
  );
  assert.equal(t1At17.job.job.technicianId, a.techId);
  await expectReject(
    assignJob(T2, jobB.job.job.id, { technicianId: b.techId, date: "2026-11-27", startHour: 17 }, office, sql),
    400,
    startPastDayEndMessage(2, 18)
  );
  const t2At16 = await assignJob(
    T2,
    jobB.job.job.id,
    { technicianId: b.techId, date: "2026-11-27", startHour: 16 },
    office,
    sql
  );
  assert.equal(t2At16.job.job.technicianId, b.techId);
  await expectReject(
    assignJob(T2, jobA.job.job.id, { technicianId: b.techId, date: "2026-11-27", startHour: 16 }, office, sql),
    404
  );
  await db.close();
});

test("PGlite: assign of a legacy invalid saved duration uses the job-page copy", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", durationHours: 2 },
    office,
    sql
  );
  await db.exec("ALTER TABLE public.service_jobs DROP CONSTRAINT service_jobs_duration_hours_range_chk");
  await sql("UPDATE public.service_jobs SET duration_hours = 0 WHERE id = $1::uuid", [created.job.job.id]);
  const err = await expectReject(
    assignJob(T1, created.job.job.id, { technicianId: a.techId, date: "2026-11-27", startHour: 9 }, office, sql),
    400,
    SAVED_DURATION_INVALID_ERROR
  );
  assert.notEqual((err as Error).message, DURATION_HOURS_RANGE_ERROR);
  await expectReject(
    assignJob(T1, created.job.job.id, { technicianId: a.techId, date: "2026-11-27", startHour: 18 }, office, sql),
    400,
    SAVED_DURATION_INVALID_ERROR
  );
  await db.close();
});

test("PGlite: createJob assigned in-band start is capped the same way as assignJob", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const base = {
    customerId: a.customerId,
    locationId: a.locationId,
    jobType: "Repair" as const,
    technicianId: a.techId,
    date: "2026-11-27",
    durationHours: 2,
  };
  const ok = await createJob(T1, { ...base, startHour: 17 }, office, sql);
  assert.equal(ok.job.job.durationHours, 2);
  await expectReject(createJob(T1, { ...base, startHour: 18 }, office, sql), 400, startPastDayEndMessage(2, 19));
  await db.close();
});

test("updateJob duration cap is in the store function", function () {
  const src = readFileSync(join(here, "jobsStore.ts"), "utf8");
  const start = src.indexOf("export async function updateJob");
  const end = src.indexOf("export async function", start + "export async function".length);
  const fn = src.slice(start, end < 0 ? src.length : end);
  assert.match(fn, /assertAssignedStartFitsDay\(hour, patch\.durationHours, settings\.dayStartHour, settings\.dayEndHour\)/);
  assert.match(fn, /loadSettings\(tenantId, sql\)/);
  assert.match(fn, /if \(technicianId && startIso\)/);
});

test("PGlite: updateJob duration cap rejects 17:00 2h → 8h and keeps the row", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const created = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", durationHours: 2 },
    office,
    sql
  );
  const assigned = await assignJob(
    T1,
    created.job.job.id,
    { technicianId: a.techId, date: "2026-11-27", startHour: 17 },
    office,
    sql
  );
  const startIso = assigned.job.job.scheduledStart;
  await expectReject(
    updateJob(T1, created.job.job.id, { durationHours: 8 }, office, sql),
    400,
    startPastDayEndMessage(8, 19)
  );
  const again = await getJobDetail(T1, created.job.job.id, {}, sql);
  assert.ok(again);
  assert.equal(again.job.durationHours, 2);
  assert.equal(again.job.scheduledStart, startIso);
  assert.equal(again.job.technicianId, a.techId);

  const shorter = await updateJob(T1, created.job.job.id, { durationHours: 1.5 }, office, sql);
  assert.equal(shorter.job.job.durationHours, 1.5);
  assert.equal(shorter.job.job.scheduledStart, startIso);
  await db.close();
});

test("PGlite: updateJob duration cap skips off-hours, unassigned, and null-start jobs", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const overnight = await createJob(
    T1,
    {
      customerId: a.customerId,
      locationId: a.locationId,
      jobType: "Repair",
      technicianId: a.techId,
      date: "2026-11-27",
      startHour: 22,
      durationHours: 2,
    },
    office,
    sql
  );
  const overnight8 = await updateJob(T1, overnight.job.job.id, { durationHours: 8 }, office, sql);
  assert.equal(overnight8.job.job.durationHours, 8);

  const unassigned = await createJob(
    T1,
    { customerId: a.customerId, locationId: a.locationId, jobType: "Repair", durationHours: 2 },
    office,
    sql
  );
  assert.equal(unassigned.job.job.technicianId, null);
  assert.equal(unassigned.job.job.scheduledStart, null);
  const unassigned8 = await updateJob(T1, unassigned.job.job.id, { durationHours: 8 }, office, sql);
  assert.equal(unassigned8.job.job.durationHours, 8);

  const wanted = await createJob(
    T1,
    {
      customerId: a.customerId,
      locationId: a.locationId,
      jobType: "Repair",
      date: "2026-11-27",
      startHour: 17,
      durationHours: 2,
    },
    office,
    sql
  );
  assert.equal(wanted.job.job.technicianId, null);
  assert.ok(wanted.job.job.scheduledStart);
  const wanted8 = await updateJob(T1, wanted.job.job.id, { durationHours: 8 }, office, sql);
  assert.equal(wanted8.job.job.durationHours, 8);
  await db.close();
});

test("PGlite: updateJob duration cap uses the caller's tenant dayEnd", async function () {
  const { db, sql } = await setup();
  const a = await seedTenant(sql, T1, { customer: "Customer 1", tech: "Tech A" });
  const b = await seedTenant(sql, T2, { customer: "Customer 2", tech: "Tech B" });
  await sql(
    "INSERT INTO public.service_settings (tenant_id, day_end_hour, timezone) VALUES ($1::uuid, 18, 'America/New_York')",
    [T2]
  );
  const jobA = await createJob(
    T1,
    {
      customerId: a.customerId,
      locationId: a.locationId,
      jobType: "Repair",
      technicianId: a.techId,
      date: "2026-11-27",
      startHour: 16,
      durationHours: 2,
    },
    office,
    sql
  );
  const jobB = await createJob(
    T2,
    {
      customerId: b.customerId,
      locationId: b.locationId,
      jobType: "Repair",
      technicianId: b.techId,
      date: "2026-11-27",
      startHour: 16,
      durationHours: 2,
    },
    office,
    sql
  );
  await expectReject(
    updateJob(T2, jobB.job.job.id, { durationHours: 8 }, office, sql),
    400,
    startPastDayEndMessage(8, 18)
  );
  const t2 = await getJobDetail(T2, jobB.job.job.id, {}, sql);
  assert.ok(t2);
  assert.equal(t2.job.durationHours, 2);
  await expectReject(
    updateJob(T1, jobA.job.job.id, { durationHours: 8 }, office, sql),
    400,
    startPastDayEndMessage(8, 19)
  );
  await expectReject(updateJob(T2, jobA.job.job.id, { durationHours: 8 }, office, sql), 404);
  await db.close();
});
