#!/usr/bin/env node
/**
 * Real-Postgres concurrency check for membership_field_permissions upserts.
 * PGlite is single-connection and cannot prove this. Skip gracefully when no PG.
 *
 *   COST_MARGIN_PG_URL=postgres://... node scripts/service-cost-margin-pg-race.mjs
 *
 * Throwaway Postgres 17 only. Refuses DATABASE_URL / prod. Exit 0 on skip or pass.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.COST_MARGIN_PG_URL || process.env.PG_RACE_URL || "";

function skip(reason) {
  console.log("skip: " + reason);
  process.exit(0);
}

if (!url) skip("set COST_MARGIN_PG_URL to a throwaway Postgres 17 (not DATABASE_URL / prod)");
if (process.env.DATABASE_URL && url === process.env.DATABASE_URL) {
  skip("refusing to run against DATABASE_URL");
}

let pg;
try {
  pg = require("pg");
} catch {
  skip("pg module not installed (npm i pg); not a CI failure");
}

const TENANT = "11111111-1111-4111-8111-111111111111";
const N = 16;
const CREATE_SQL = readFileSync(join(root, "app/lib/auth/fieldPermissions.sql"), "utf8");
const ROLLBACK_SQL = readFileSync(join(root, "app/lib/auth/fieldPermissions.rollback.sql"), "utf8");
const { Client } = pg;

function clientSql(client) {
  return async function (text, values) {
    const res = await client.query(text, values || []);
    return res.rows;
  };
}

async function main() {
  const admin = new Client({ connectionString: url });
  await admin.connect();
  const version = await admin.query("SHOW server_version");
  console.log("pg version " + version.rows[0].server_version);
  await admin.query("DO $$ BEGIN CREATE ROLE authenticator; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
  await admin.query("CREATE TABLE IF NOT EXISTS public.tenants (id uuid PRIMARY KEY, name text)");
  await admin.query("CREATE TABLE IF NOT EXISTS public.users (id uuid PRIMARY KEY)");
  await admin.query("INSERT INTO public.tenants (id, name) VALUES ($1, 'Race') ON CONFLICT (id) DO NOTHING", [TENANT]);
  await admin.query(CREATE_SQL);
  await admin.query("DELETE FROM public.membership_field_permissions WHERE tenant_id = $1", [TENANT]);

  const { setFlag, load, VIEW_COST_MARGIN_FIELD } = await import("../app/lib/auth/fieldPermissions.ts");

  const userIds = [];
  for (let i = 0; i < N; i++) userIds.push(randomUUID());
  for (let i = 0; i < N; i++) {
    await admin.query("INSERT INTO public.users (id) VALUES ($1) ON CONFLICT (id) DO NOTHING", [userIds[i]]);
  }

  const clients = [];
  for (let i = 0; i < N; i++) {
    const c = new Client({ connectionString: url });
    await c.connect();
    clients.push(c);
  }

  let started = Date.now();
  await Promise.all(
    clients.map(function (c, i) {
      return setFlag(clientSql(c), userIds[i], TENANT, VIEW_COST_MARGIN_FIELD, i % 2 === 0);
    })
  );
  const firstMs = Date.now() - started;
  const firstCount = await admin.query(
    "SELECT count(*)::int AS n FROM public.membership_field_permissions WHERE tenant_id = $1",
    [TENANT]
  );
  console.log("first-writes rows=" + firstCount.rows[0].n + " expected=" + N + " ms=" + firstMs);
  if (firstCount.rows[0].n !== N) {
    console.error("expected " + N + " rows for " + N + " users, got " + firstCount.rows[0].n);
    process.exit(1);
  }
  for (let i = 0; i < N; i++) {
    const fields = await load(clientSql(admin), userIds[i], TENANT);
    if (fields[VIEW_COST_MARGIN_FIELD] !== (i % 2 === 0)) {
      console.error("lost or wrong viewCostMargin for user " + userIds[i]);
      process.exit(1);
    }
  }
  console.log("pass: " + N + " parallel first-writes → " + N + " rows, 0 lost keys");

  const oneUser = userIds[0];
  started = Date.now();
  await Promise.all(
    clients.map(function (c, i) {
      return setFlag(clientSql(c), oneUser, TENANT, "k" + i, true);
    })
  );
  const keysMs = Date.now() - started;
  const oneCount = await admin.query(
    "SELECT count(*)::int AS n FROM public.membership_field_permissions WHERE user_id = $1 AND tenant_id = $2",
    [oneUser, TENANT]
  );
  const oneFields = await load(clientSql(admin), oneUser, TENANT);
  const keyCount = Object.keys(oneFields).filter(function (k) {
    return k.indexOf("k") === 0;
  }).length;
  console.log("one-user rows=" + oneCount.rows[0].n + " extraKeys=" + keyCount + " ms=" + keysMs);
  if (oneCount.rows[0].n !== 1) {
    console.error("expected 1 row for one user, got " + oneCount.rows[0].n);
    process.exit(1);
  }
  if (keyCount !== N) {
    console.error("expected " + N + " extra keys, got " + keyCount + " fields=" + JSON.stringify(oneFields));
    process.exit(1);
  }
  console.log("pass: " + N + " parallel key writes on one user → 1 row, " + N + " keys");

  for (let i = 0; i < clients.length; i++) await clients[i].end();

  await admin.query(ROLLBACK_SQL);
  try {
    await admin.query("SELECT 1 FROM public.membership_field_permissions LIMIT 0");
    console.error("rollback left membership_field_permissions in place");
    process.exit(1);
  } catch (e) {
    const code = e && e.code;
    if (code !== "42P01") {
      console.error("expected 42P01 after rollback, got", e);
      process.exit(1);
    }
  }
  console.log("pass: rollback dropped public.membership_field_permissions");
  await admin.end();
}

main().catch(function (e) {
  console.error(e);
  process.exit(1);
});
