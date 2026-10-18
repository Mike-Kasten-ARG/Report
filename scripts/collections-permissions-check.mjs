#!/usr/bin/env node
import { existsSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const checks = [];

function check(name, ok, detail) {
  checks.push({ name: name, ok: !!ok, detail: detail || "" });
}

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function exists(rel) {
  return existsSync(join(root, rel));
}

const dbAccess = read("app/lib/collections/dbAccess.ts");
const store = read("app/lib/collections/store.ts");
const exceptionStore = read("app/lib/collections/exceptionStore.ts");
const followUps = read("app/lib/collections/followUpStore.ts");
const assignments = read("app/lib/collections/assignmentStore.ts");
const letterTypes = read("app/lib/collections/letterTypeStore.ts");
const letterAssign = read("app/lib/collections/letterAssign.ts");
const letterSends = read("app/lib/collections/letterSendLedger.ts");
const chasePause = read("app/lib/collections/chasePauseStore.ts");
const customerLogos = read("app/lib/collections/customerLogos.ts");
const letterhead = read("app/lib/collections/letterhead.ts");
const ownerSql = read("app/lib/collections/owner-setup.sql");
const promisesSql = read("app/lib/collections/promises.sql");
const exceptionsSql = read("app/lib/collections/exceptions.sql");
const followUpSql = read("app/lib/collections/task-follow-ups.sql");
const assignmentSql = read("app/lib/collections/assignment.sql");
const letterTypesSql = read("app/lib/collections/letter-types.sql");
const letterAssignSql = read("app/lib/collections/letter-assignments.sql");
const letterSendsSql = read("app/lib/collections/letter-sends.sql");
const chaseSql = read("app/lib/collections/chase-pauses.sql");
const customerLogosSql = read("app/lib/collections/customer-logos.sql");
const letterheadSql = read("app/lib/collections/letterhead.sql");
const db = read("app/lib/db.ts");
const crmDb = read("app/lib/crm/db.ts");
const pkg = read("package.json");

check("collections stay on DATABASE_URL", /getSql/.test(store) && /DATABASE_URL is not set/.test(db));
check("collections do not use CRM_DATABASE_URL", !/CRM_DATABASE_URL/.test(store) && /CRM_DATABASE_URL/.test(crmDb));
check(
  "probe promises + notes",
  /to_regclass\('public\.collection_promises'\)/.test(store) && /to_regclass\('public\.collection_notes'\)/.test(store)
);
check("probe follow-ups", /SELECT 1 FROM public.collection_task_follow_ups LIMIT 0/.test(followUps));
check("probe collector assignments", /SELECT 1 FROM public.collection_assignments LIMIT 0/.test(assignments));
check("probe letter types", /SELECT 1 FROM public.collection_letter_types LIMIT 0/.test(letterTypes));
check("probe letter assignments", /SELECT 1 FROM public.collection_letter_assignments LIMIT 0/.test(letterAssign));
check("probe letter sends", /SELECT 1 FROM public.collection_letter_sends LIMIT 0/.test(letterSends));
check("probe chase pauses", /SELECT 1 FROM public.collection_chase_pauses LIMIT 0/.test(chasePause));
check("probe customer logos", /SELECT 1 FROM public.collection_customer_logos LIMIT 0/.test(customerLogos));
check(
  "probe letterhead settings",
  /SELECT sender_name, logo_url, updated_at, updated_by FROM public.collection_letterhead_settings LIMIT 0/.test(letterhead)
);
check("owner SQL grants promises", /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_promises TO authenticator/.test(ownerSql) && /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_promises TO authenticator/.test(promisesSql));
check("owner SQL grants notes", /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_notes TO authenticator/.test(ownerSql));
check(
  "probe exceptions",
  /to_regclass\('public\.collection_exceptions'\)/.test(exceptionStore) &&
    /SELECT invoice_ids, exception_type, status, reason FROM public.collection_exceptions LIMIT 0/.test(exceptionStore)
);
check(
  "owner SQL grants exceptions",
  /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_exceptions TO authenticator/.test(ownerSql) &&
    /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_exceptions TO authenticator/.test(exceptionsSql)
);
check(
  "app CREATE exceptions omits tenants FK",
  /CREATE TABLE IF NOT EXISTS public\.collection_exceptions/.test(exceptionStore) &&
    !/tenant_id uuid NOT NULL REFERENCES public\.tenants/.test(exceptionStore)
);
check("exceptions SQL is not NTE and not CRM", !/NTE_/.test(exceptionsSql) && /not CRM_DATABASE_URL/.test(exceptionsSql));
check("owner SQL grants follow-ups", /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_task_follow_ups TO authenticator/.test(ownerSql) && /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_task_follow_ups TO authenticator/.test(followUpSql));
check("owner SQL grants collector assignments", /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_assignments TO authenticator/.test(ownerSql) && /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_assignments TO authenticator/.test(assignmentSql));
check("owner SQL grants assignment history", /GRANT SELECT, INSERT ON public.collection_assignment_history TO authenticator/.test(ownerSql) && /GRANT SELECT, INSERT ON public.collection_assignment_history TO authenticator/.test(assignmentSql));
check("owner SQL grants letter types", /GRANT SELECT, INSERT, UPDATE ON public.collection_letter_types TO authenticator/.test(ownerSql) && /GRANT SELECT, INSERT, UPDATE ON public.collection_letter_types TO authenticator/.test(letterTypesSql));
check("owner SQL grants letter assignments", /GRANT SELECT, INSERT ON public.collection_letter_assignments TO authenticator/.test(ownerSql) && /GRANT SELECT, INSERT ON public.collection_letter_assignments TO authenticator/.test(letterAssignSql));
check("owner SQL grants letter sends", /GRANT SELECT, INSERT, UPDATE ON public.collection_letter_sends TO authenticator/.test(ownerSql) && /GRANT SELECT, INSERT, UPDATE ON public.collection_letter_sends TO authenticator/.test(letterSendsSql));
check("owner SQL grants chase pauses", /GRANT SELECT, INSERT, UPDATE ON public.collection_chase_pauses TO authenticator/.test(ownerSql) && /GRANT SELECT, INSERT, UPDATE ON public.collection_chase_pauses TO authenticator/.test(chaseSql));
check("owner SQL grants customer logos", /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_customer_logos TO authenticator/.test(ownerSql) && /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_customer_logos TO authenticator/.test(customerLogosSql));
check(
  "owner SQL grants letterhead settings",
  /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_letterhead_settings TO authenticator/.test(ownerSql) &&
    /GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_letterhead_settings TO authenticator/.test(letterheadSql)
);
check("owner SQL is DATABASE_URL not CRM", /CRM_DATABASE_URL/.test(ownerSql) && /Do NOT run against CRM_DATABASE_URL/.test(ownerSql));
check("npm test includes dbAccess", /scripts\/run-tests\.mjs/.test(pkg) && exists("app/lib/collections/dbAccess.test.ts"));
check(
  "npm test includes exceptions",
  /scripts\/run-tests\.mjs/.test(pkg) &&
    exists("app/lib/collections/exceptionModel.test.ts") &&
    exists("app/lib/collections/exceptionWorkflow.test.ts") &&
    exists("app/lib/collections/exceptionsSchema.test.ts") &&
    exists("app/lib/collections/exceptionEligible.test.ts")
);
check("setup helper skips DDL when readable", /collectionsTablesReadable/.test(dbAccess) && /collectionsSetupHttpStatus/.test(dbAccess));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Collections permissions check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
