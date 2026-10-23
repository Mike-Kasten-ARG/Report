import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CRM_ACCOUNTS_TABLE,
  CRM_ACTIVITY_TABLE,
  CRM_AUDIT_TABLE,
  CRM_CONTACTS_TABLE,
  CRM_DATABASE_URL_ENV,
  CRM_PROSPECTS_TABLE,
  crmDatabaseStatus,
  crmDatabaseUrl,
  crmDatabaseUrlFromEnv,
  getCrmSql,
  isCrmDatabaseConfigured,
} from "./db";

const here = dirname(fileURLToPath(import.meta.url));
const BI_URL = "postgresql://user:password@ep-bi.example.com/bi?sslmode=require";
const CRM_URL = "postgresql://user:password@ep-crm.example.com/crm?sslmode=require";

test("shared CRM helper uses CRM_DATABASE_URL and rejects DATABASE_URL", function () {
  const env: NodeJS.Dict<string> = { DATABASE_URL: BI_URL };
  assert.equal(CRM_DATABASE_URL_ENV, "CRM_DATABASE_URL");
  assert.equal(isCrmDatabaseConfigured(env), false);
  assert.equal(crmDatabaseUrl(env), "");
  assert.deepEqual(crmDatabaseStatus(env), { configured: false });
  assert.throws(function () {
    crmDatabaseUrlFromEnv(env);
  }, /CRM_DATABASE_URL is not set/);

  env.CRM_DATABASE_URL = BI_URL;
  assert.equal(isCrmDatabaseConfigured(env), false);
  assert.throws(function () {
    crmDatabaseUrlFromEnv(env);
  }, /not DATABASE_URL/);
  try {
    crmDatabaseUrlFromEnv(env);
  } catch (err) {
    assert.doesNotMatch(String((err as Error).message), /Hermes/i);
  }

  env.CRM_DATABASE_URL = CRM_URL;
  assert.equal(isCrmDatabaseConfigured(env), true);
  assert.equal(crmDatabaseUrlFromEnv(env), CRM_URL);
  assert.equal(typeof getCrmSql(env), "function");
});

test("shared CRM helper source stays server-only", function () {
  const src = readFileSync(join(here, "db.ts"), "utf8");
  assert.match(src, /CRM_DATABASE_URL/);
  assert.match(src, /registerPgDateParser/);
  assert.doesNotMatch(src, /process\.env\.NEXT_PUBLIC_CRM_DATABASE_URL/);
  assert.match(src, /Never NEXT_PUBLIC_/);
  assert.equal(CRM_ACCOUNTS_TABLE, "public.nte_customer");
  assert.equal(CRM_CONTACTS_TABLE, "public.nte_contacts");
  assert.equal(CRM_ACTIVITY_TABLE, "public.crm_activities");
  assert.equal(CRM_AUDIT_TABLE, "public.crm_audit_events");
  assert.equal(CRM_PROSPECTS_TABLE, "public.crm_prospects");
  const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_opportunities/);
  assert.match(schemaSql, /Do NOT run against BI DATABASE_URL/);
});
