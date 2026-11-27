import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import type { ServiceSql } from "./db";
import { zonedHourToInstant } from "./dispatch";
import type { JobActor } from "./jobsModel";
import {
  assignJob,
  createJob,
  getJobDetail,
  listJobEvents,
  listJobs,
  loadBoard,
  loadMyDay,
  setJobStatus,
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
