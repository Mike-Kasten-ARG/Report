#!/usr/bin/env node
/**
 * Seed the locked customer demo login (Coder 4).
 *
 * Username: Demo
 * Password: process.env.DEMO_PASSWORD or AskMike123
 * forceDemo=true (public.users.force_demo)
 * Not master. BI + CRM + Collections explore (readonly membership).
 *
 * Never ALTER nte_*. Never print the password. Password handoff is CPO/Mike
 * only via this script + scripts/README-demo-login.md — not public pages.
 */

import { neon } from "@neondatabase/serverless";
import bcrypt from "bcryptjs";

const BCRYPT_COST = 10;
const DEMO_USERNAME = "Demo";
const DEFAULT_DEMO_PASSWORD = "AskMike123";
const FORCE_DEMO_FIELD = "forceDemo";
const FORCE_DEMO_COLUMN = "force_demo";
const MEMBERSHIP_ROLE = "readonly";
const CRM_BOOK_ROLE = "manager";
const CRM_BOOK_SLSMAN = "*";
const DEFAULT_TENANT_TAG = "yb";

function die(message) {
  console.error("[seed-demo-login] " + message);
  process.exit(1);
}

function str(value) {
  return String(value == null ? "" : value).trim();
}

function errMsg(e) {
  return e && e.message ? String(e.message) : String(e || "error");
}

function isNteAlter(sqlText) {
  return /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?nte_/i.test(String(sqlText || ""));
}

function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) die("DATABASE_URL is not set");
  return neon(url);
}

async function columnNames(sql, table) {
  const rows = await sql`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${table}
  `;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const name = str(rows[i].column_name);
    if (name) out.push(name);
  }
  return out;
}

function hasColumn(cols, name) {
  const wanted = String(name || "").toLowerCase();
  for (let i = 0; i < cols.length; i++) {
    if (String(cols[i] || "").toLowerCase() === wanted) return cols[i];
  }
  return "";
}

async function ensureForceDemoColumn(sql) {
  let cols = await columnNames(sql, "users");
  const existing =
    hasColumn(cols, FORCE_DEMO_COLUMN) ||
    hasColumn(cols, FORCE_DEMO_FIELD) ||
    hasColumn(cols, "forcedemo");
  if (existing) return { column: existing, created: false };
  const ddl = "ALTER TABLE public.users ADD COLUMN IF NOT EXISTS force_demo boolean NOT NULL DEFAULT FALSE";
  if (isNteAlter(ddl)) die("refusing NTE_* ALTER");
  try {
    await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS force_demo boolean NOT NULL DEFAULT FALSE`;
  } catch (e) {
    return { column: "", created: false, error: errMsg(e) };
  }
  cols = await columnNames(sql, "users");
  const created = hasColumn(cols, FORCE_DEMO_COLUMN) || hasColumn(cols, FORCE_DEMO_FIELD);
  return { column: created, created: !!created };
}

async function resolveTenant(sql) {
  const wanted = str(process.env.DEMO_TENANT_TAG) || DEFAULT_TENANT_TAG;
  const tagged = await sql`
    SELECT id, name, company_tag
    FROM public.tenants
    WHERE active IS TRUE AND deleted_at IS NULL AND LOWER(TRIM(company_tag)) = LOWER(${wanted})
    ORDER BY name
    LIMIT 1
  `;
  if (tagged && tagged[0] && tagged[0].id) return tagged[0];
  const any = await sql`
    SELECT id, name, company_tag
    FROM public.tenants
    WHERE active IS TRUE AND deleted_at IS NULL
    ORDER BY name
    LIMIT 1
  `;
  if (any && any[0] && any[0].id) return any[0];
  die("no active tenant found for Demo membership");
}

async function upsertDemoUser(sql, passwordHash) {
  const existing = await sql`
    SELECT id, username, is_master, active
    FROM public.users
    WHERE LOWER(TRIM(username)) = LOWER(${DEMO_USERNAME})
    LIMIT 1
  `;
  if (existing && existing[0] && existing[0].id) {
    const id = str(existing[0].id);
    await sql`
      UPDATE public.users
      SET password_hash = ${passwordHash},
          is_master = FALSE,
          active = TRUE
      WHERE id = ${id}::uuid
    `;
    return { id: id, created: false };
  }
  const rows = await sql`
    INSERT INTO public.users (username, password_hash, is_master, active)
    VALUES (${DEMO_USERNAME}, ${passwordHash}, FALSE, TRUE)
    RETURNING id
  `;
  if (!rows || !rows[0] || !rows[0].id) die("failed to insert Demo user");
  return { id: str(rows[0].id), created: true };
}

async function setForceDemo(sql, userId, column) {
  if (!column) return false;
  const key = String(column).toLowerCase();
  if (key === "force_demo" || key === "forcedemo") {
    await sql`
      UPDATE public.users
      SET force_demo = TRUE
      WHERE id = ${userId}::uuid
    `;
    return true;
  }
  return false;
}

async function replaceMembership(sql, userId, tenantId) {
  await sql`DELETE FROM public.memberships WHERE user_id = ${userId}::uuid`;
  await sql`
    INSERT INTO public.memberships (user_id, tenant_id, role)
    VALUES (${userId}::uuid, ${tenantId}::uuid, ${MEMBERSHIP_ROLE})
  `;
  try {
    await sql`
      DELETE FROM public.membership_tab_permissions
      WHERE user_id = ${userId}::uuid
    `;
  } catch (e) {
    const msg = errMsg(e).toLowerCase();
    if (msg.indexOf("does not exist") < 0 && msg.indexOf("permission denied") < 0) throw e;
  }
}

async function seedCrmUserAccess(sql, userId, tenantId) {
  try {
    await sql`SELECT 1 FROM public.crm_user_access LIMIT 0`;
  } catch (e) {
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS public.crm_user_access (
          user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
          tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          enabled boolean NOT NULL DEFAULT TRUE,
          updated_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (user_id, tenant_id)
        )
      `;
    } catch (createErr) {
      return { ok: false, error: errMsg(createErr) };
    }
  }
  try {
    await sql`
      INSERT INTO public.crm_user_access (user_id, tenant_id, enabled, updated_at)
      VALUES (${userId}::uuid, ${tenantId}::uuid, TRUE, now())
      ON CONFLICT (user_id, tenant_id) DO NOTHING
    `;
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

async function seedCrmExploreBook(sql, userId, tenantId) {
  try {
    await sql`SELECT 1 FROM public.crm_user_salesman LIMIT 0`;
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
  try {
    await sql`
      DELETE FROM public.crm_user_salesman
      WHERE user_id = ${userId}::uuid AND tenant_id = ${tenantId}::uuid
    `;
    await sql`
      INSERT INTO public.crm_user_salesman (user_id, tenant_id, slsman, role)
      VALUES (${userId}::uuid, ${tenantId}::uuid, ${CRM_BOOK_SLSMAN}, ${CRM_BOOK_ROLE})
    `;
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

async function main() {
  const password = str(process.env.DEMO_PASSWORD) || DEFAULT_DEMO_PASSWORD;
  if (!password) die("DEMO_PASSWORD is empty");
  const sql = getSql();
  const tenant = await resolveTenant(sql);
  const tenantId = str(tenant.id);
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  const user = await upsertDemoUser(sql, passwordHash);
  const forceCol = await ensureForceDemoColumn(sql);
  const forceDemoSet = await setForceDemo(sql, user.id, forceCol.column);
  await replaceMembership(sql, user.id, tenantId);
  const crmBook = await seedCrmExploreBook(sql, user.id, tenantId);
  const crmAccess = await seedCrmUserAccess(sql, user.id, tenantId);

  const summary = {
    ok: true,
    username: DEMO_USERNAME,
    userId: user.id,
    created: user.created,
    isMaster: false,
    forceDemo: forceDemoSet,
    forceDemoField: FORCE_DEMO_FIELD,
    forceDemoColumn: forceCol.column || FORCE_DEMO_COLUMN,
    membershipRole: MEMBERSHIP_ROLE,
    products: ["bi", "crm", "collections"],
    productsNote: "Session forceDemo grants BI+CRM+Collections without changing tenant product flags",
    tenantId: tenantId,
    tenantName: tenant.name || null,
    tenantCompanyTag: tenant.company_tag || null,
    crmBook: crmBook.ok ? { role: CRM_BOOK_ROLE, slsman: CRM_BOOK_SLSMAN } : { skipped: true, error: crmBook.error },
    crmUserAccess: crmAccess.ok ? { enabled: true } : { skipped: true, error: crmAccess.error },
    passwordSource: str(process.env.DEMO_PASSWORD) ? "DEMO_PASSWORD" : "default",
    nteAlter: false,
  };
  if (!forceDemoSet) {
    summary.ok = false;
    summary.error =
      "forceDemo column missing on public.users — Coder 2 must add force_demo (forceDemo). User + explore perms were still written.";
  }
  console.log(JSON.stringify(summary, null, 2));
  if (!forceDemoSet) process.exit(2);
}

main().catch(function (e) {
  die(errMsg(e));
});
