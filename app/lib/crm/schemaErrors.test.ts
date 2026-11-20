import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TenantAuthError } from "../auth/tenantAuthError";
import { FORBIDDEN_TENANT, PICK_ONE_COMPANY, PICK_ONE_TENANT } from "../tenantScopeConstants";
import {
  CRM_GENERIC_SETUP,
  CRM_SCHEMA_SQL,
  CRM_SELECT_TENANT,
  crmPageError,
  crmRouteStatus,
  crmTableIdent,
  crmTableSetupError,
  isCrmMissingRelation,
  isCrmPermissionError,
  isCrmSchemaSetupError,
  isCrmSetupMessage,
  wrapCrmDb,
} from "./schemaErrors";

const here = dirname(fileURLToPath(import.meta.url));

test("CRM setup errors map permission denied to TODO(backend) GRANT copy", function () {
  const denied = crmTableSetupError({
    table: "public.crm_opportunities",
    privileges: "SELECT, INSERT, UPDATE",
    error: new Error("permission denied for table crm_opportunities"),
  });
  assert.match(denied, /^TODO\(backend\):/);
  assert.match(denied, /GRANT SELECT, INSERT, UPDATE ON public\.crm_opportunities/);
  assert.match(denied, /CRM_DATABASE_URL role/);
  assert.match(denied, /app\/lib\/crm\/schema\.sql/);
  assert.doesNotMatch(denied, /permission denied/);
  assert.doesNotMatch(denied, /Hermes/i);
  const fromTodo = crmTableSetupError({ table: "public.crm_quotes", privileges: "SELECT", error: denied });
  assert.match(fromTodo, /^TODO\(backend\): GRANT SELECT ON public\.crm_quotes/);
  assert.doesNotMatch(fromTodo, /crm_opportunities/);
  assert.doesNotMatch(fromTodo, /permission denied/);

  const inform = crmTableSetupError({
    table: "nte_contacts",
    privileges: "SELECT, INSERT, UPDATE",
    error: new Error("permission denied for schema public"),
    inform: true,
  });
  assert.match(inform, /GRANT SELECT, INSERT, UPDATE ON public\.nte_contacts/);
  assert.match(inform, /Do not CREATE this Inform table from the app/);
  assert.doesNotMatch(inform, /permission denied/);
  assert.doesNotMatch(inform, /If the table is missing, CREATE/);
});

test("CRM setup classifiers and HTTP status", function () {
  assert.equal(isCrmPermissionError(new Error("permission denied for schema public")), true);
  assert.equal(isCrmMissingRelation(new Error('relation "crm_quotes" does not exist')), true);
  assert.equal(isCrmMissingRelation(new Error('column "stage" does not exist')), false);
  assert.equal(isCrmSchemaSetupError(new Error("TODO(backend): GRANT SELECT ON public.x")), true);
  assert.equal(isCrmSetupMessage("CRM_DATABASE_URL is not set"), true);
  assert.equal(isCrmSetupMessage("TODO(backend): GRANT SELECT ON public.crm_activities"), true);
  assert.equal(isCrmSetupMessage("No nte_contacts columns available to insert"), true);
  assert.equal(crmRouteStatus("permission denied for table crm_prospects"), 503);
  assert.equal(crmRouteStatus("Failed to load CRM accounts"), 500);
  assert.equal(crmTableIdent("public.crm_activities"), "crm_activities");
  assert.equal(CRM_SCHEMA_SQL, "app/lib/crm/schema.sql");
});

test("CRM runtime modules do not CREATE; owner pack has GRANT + CREATE IF NOT EXISTS", function () {
  const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schemaSql, /CRM_DATABASE_URL/);
  assert.match(schemaSql, /GRANT USAGE ON SCHEMA public TO authenticator/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_customer/);
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.nte_contacts/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_quotes_h/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_quotes_d/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_quotes_converted/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_so_h/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_so_d/);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_opportunities/);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_quotes/);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_activities/);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_audit_events/);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_prospects/);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_geo_cache/);
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_opportunities/);
  assert.match(schemaSql, /GRANT SELECT, INSERT ON TABLE public\.crm_audit_events/);
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_geo_cache/);
  assert.match(schemaSql, /Do NOT run against BI DATABASE_URL/);

  assert.match(schemaSql, /ADD COLUMN IF NOT EXISTS account_cust_num/);
  assert.match(schemaSql, /ADD COLUMN IF NOT EXISTS follow_up_at/);
  assert.match(schemaSql, /ADD COLUMN IF NOT EXISTS next_action /);
  assert.match(schemaSql, /ADD COLUMN IF NOT EXISTS next_action_due/);
  assert.match(schemaSql, /ALTER TABLE public\.crm_opportunities ADD COLUMN IF NOT EXISTS created_by/);
  assert.match(schemaSql, /ALTER TABLE public\.crm_quotes ADD COLUMN IF NOT EXISTS created_by/);
  assert.match(schemaSql, /ALTER TABLE public\.crm_prospects ADD COLUMN IF NOT EXISTS created_by_id/);
  assert.match(schemaSql, /crm_activities_follow_up_idx/);
  assert.match(schemaSql, /crm_activities_account_idx/);
  assert.match(schemaSql, /crm_activities_opportunity_idx/);
  assert.doesNotMatch(schemaSql, /ALTER TABLE public\.nte_/i);

  const runtime = [
    "accounts.ts",
    "contacts.ts",
    "opportunities.ts",
    "activity.ts",
    "activitiesMvp.ts",
    "activitiesActions.ts",
    "audit.ts",
    "prospects.ts",
    "geo.ts",
    "geoLocate.ts",
    "quoteTruth.ts",
  ];
  for (let i = 0; i < runtime.length; i++) {
    const src = readFileSync(join(here, runtime[i]), "utf8");
    assert.doesNotMatch(src, /CREATE TABLE/i, runtime[i] + " must not CREATE");
  }
  const contactsSrc = readFileSync(join(here, "contacts.ts"), "utf8");
  assert.doesNotMatch(contactsSrc, /SELECT \* FROM/, "contacts must not SELECT * (CIM password_hash lockdown)");
  assert.doesNotMatch(contactsSrc, /RETURNING \*/, "contacts must not RETURNING * (CIM password_hash lockdown)");
  assert.match(contactsSrc, /contactSelectSql/);
  assert.match(contactsSrc, /contactReturningSql/);
  const probeSrc = readFileSync(join(here, "schemaErrors.ts"), "utf8");
  assert.match(probeSrc, /SELECT 1 FROM public\." \+ name \+ " LIMIT 0/);
  assert.doesNotMatch(probeSrc, /CREATE TABLE IF NOT EXISTS/i);
});

test("crmPageError never returns non-setup driver or provider text", function () {
  const raw =
    'Resend error: invalid API key relation "zz_sentinel_c" does not exist SELECT customerId amount required';
  const coaching = crmPageError(new Error(raw), "Failed to load coaching workspace");
  assert.equal(coaching, "Failed to load coaching workspace");
  assert.equal(String(coaching).indexOf("Resend") < 0, true);
  assert.equal(String(coaching).indexOf("zz_sentinel_c") < 0, true);
  const inactivity = crmPageError(new Error(raw), "Failed to load inactivity exceptions");
  assert.equal(inactivity, "Failed to load inactivity exceptions");
  assert.equal(crmPageError(new Error("permission denied for table crm_activities"), "Failed"), CRM_GENERIC_SETUP);
  assert.equal(crmPageError(new Error("TODO(backend): GRANT SELECT ON public.crm_activities"), "Failed"), CRM_GENERIC_SETUP);
  assert.equal(crmPageError(new Error(PICK_ONE_TENANT), "Failed"), PICK_ONE_COMPANY);
  assert.equal(crmPageError(new Error(PICK_ONE_COMPANY), "Failed"), PICK_ONE_COMPANY);
  assert.equal(crmPageError(new Error(CRM_SELECT_TENANT), "Failed"), CRM_SELECT_TENANT);
  assert.equal(crmPageError(new TenantAuthError(403, CRM_SELECT_TENANT), "Failed"), CRM_SELECT_TENANT);
  assert.equal(crmPageError(new TenantAuthError(403, "Forbidden"), "Failed"), "Forbidden");
  assert.equal(crmPageError(new TenantAuthError(403, FORBIDDEN_TENANT), "Failed"), FORBIDDEN_TENANT);
  assert.equal(crmPageError(new TenantAuthError(403, "relation zz_sentinel leaked"), "Failed"), "Failed");

  const timeout = crmPageError(new Error("canceling statement due to statement timeout"), "Failed to load CRM quote");
  assert.equal(timeout, "Failed to load CRM quote");
  assert.equal(timeout.indexOf("timeout") < 0, true);
  const connection = crmPageError(new Error("connection refused"), "Failed to load CRM account");
  assert.equal(connection, "Failed to load CRM account");
  assert.equal(connection.indexOf("connection") < 0, true);
  const uuid = crmPageError(
    new Error('invalid input syntax for type uuid: "zz_sentinel_c"'),
    "Failed to load CRM opportunity"
  );
  assert.equal(uuid, "Failed to load CRM opportunity");
  assert.equal(uuid.indexOf("uuid") < 0, true);
  assert.equal(uuid.indexOf("zz_sentinel_c") < 0, true);
  const dup = crmPageError(
    new Error('duplicate key value violates unique constraint "crm_opportunities_pkey"'),
    "Failed to load CRM opportunities"
  );
  assert.equal(dup, "Failed to load CRM opportunities");
  assert.equal(dup.indexOf("duplicate") < 0, true);
  assert.equal(dup.indexOf("crm_opportunities_pkey") < 0, true);
});

test("server CRM pages map errors with crmPageError, not crmUserFacingError", function () {
  const files = [
    "app/crm/opportunities/page.tsx",
    "app/crm/opportunities/[id]/page.tsx",
    "app/crm/opportunities/dash/page.tsx",
    "app/crm/quotes/[id]/page.tsx",
    "app/crm/orders/[id]/page.tsx",
    "app/crm/accounts/[id]/page.tsx",
    "app/lib/crm/contactsEmpty.ts",
    "app/lib/crm/dashQuoteOrder.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(join(here, "../../..", files[i]), "utf8");
    assert.match(src, /crmPageError/, files[i]);
    assert.doesNotMatch(src, /crmUserFacingError/, files[i]);
  }
  const ui = readFileSync(join(here, "../../components/crm/CrmUiError.tsx"), "utf8");
  assert.doesNotMatch(ui, /crmUserFacingError/);
});

test("CRM page catches assign through crmPageError, not e.message", function () {
  const pages = [
    { file: "app/crm/opportunities/page.tsx", assign: /error = crmPageError\(e,/ },
    { file: "app/crm/opportunities/[id]/page.tsx", assign: /error = crmPageError\(e,/ },
    { file: "app/crm/opportunities/dash/page.tsx", assign: /error = crmPageError\(e,/ },
    { file: "app/crm/quotes/[id]/page.tsx", assign: /error = crmPageError\(e,/ },
    { file: "app/crm/orders/[id]/page.tsx", assign: /error = crmPageError\(e,/ },
    { file: "app/crm/accounts/[id]/page.tsx", assign: /error = crmPageError\(e,/ },
  ];
  for (let i = 0; i < pages.length; i++) {
    const src = readFileSync(join(here, "../../..", pages[i].file), "utf8");
    assert.match(src, /} catch \(e[:\s]/, pages[i].file);
    assert.match(src, pages[i].assign, pages[i].file);
    assert.doesNotMatch(src, /\berror\s*=\s*(?:e|err|error)\.message\b/, pages[i].file);
  }
});

test("wrapCrmDb maps missing-relation to setup copy and rethrows other errors", async function () {
  await assert.rejects(
    function () {
      return wrapCrmDb(
        "public.nte_contacts",
        "SELECT, INSERT, UPDATE",
        async function () {
          throw new Error('relation "nte_contacts" does not exist');
        },
        { inform: true }
      );
    },
    function (e: unknown) {
      const msg = String((e as Error).message || "");
      return (
        msg.indexOf("TODO(backend)") === 0 &&
        msg.indexOf("public.nte_contacts") >= 0 &&
        msg.indexOf("does not exist") < 0
      );
    }
  );
  const other = new Error("unique_violation deadlock");
  await assert.rejects(
    function () {
      return wrapCrmDb("public.nte_contacts", "SELECT", async function () {
        throw other;
      });
    },
    function (e: unknown) {
      return e === other;
    }
  );
});
