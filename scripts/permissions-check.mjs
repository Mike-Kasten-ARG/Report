#!/usr/bin/env node
import { readFileSync } from "fs";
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

const pack = read("scripts/hermes-lead-permissions.sql");
const matrix = read("docs/permissions-matrix.md");
const productSql = read("app/lib/auth/productAccess.sql");
const productTs = read("app/lib/auth/productAccess.ts");
const crmRoles = read("app/lib/auth/crmRoles.ts");
const crmRolesSql = read("app/lib/auth/crmRoles.sql");
const crmRolesDoc = read("docs/crm-roles.md");
const crmSchema = read("app/lib/crm/schema.sql");
const ownerSql = read("app/lib/collections/owner-setup.sql");
const nteLock = read("app/lib/nteWarehouseReadOnly.test.ts");

check(
  "pack targets steep-mode / ep-holy-recipe / neondb / neondb_owner",
  /steep-mode-39006779/.test(pack) &&
    /ep-holy-recipe-auab2r7a-pooler/.test(pack) &&
    /neondb/.test(pack) &&
    /neondb_owner/.test(pack)
);
check("pack preflight aborts WRONG NEON", /WRONG NEON/.test(pack));
check("pack has Pack A BI section", /PACK A — BI Neon/.test(pack));
check("pack has Pack B CRM section", /PACK B — CRM Neon/.test(pack) && /CRM_DATABASE_URL/.test(pack));
check("pack grants schema USAGE, CREATE", /GRANT USAGE, CREATE ON SCHEMA public/.test(pack));
check("pack grants authenticator DML", /TO authenticator/.test(pack) && /_mcubed_grant_table/.test(pack));

check("Coder 2 morning_brief CREATE+ALTER", /CREATE TABLE IF NOT EXISTS public\.morning_brief_settings/.test(pack) && /ADD COLUMN IF NOT EXISTS selected_scorecard_ids/.test(pack));
check("Coder 2 morning_brief seq GRANT", /GRANT USAGE, SELECT ON SEQUENCE public\.morning_brief_send_log_id_seq TO authenticator/.test(pack));
check("Coder 2 mom_snapshots CREATE", /CREATE TABLE IF NOT EXISTS public\.mom_snapshots/.test(pack));
check("Coder 2 gl_budget CHECKs from #162", /CONSTRAINT gl_budget_status_ck/.test(pack) && /CONSTRAINT gl_budget_line_period_ck/.test(pack));
check("Coder 2 audit_events CREATE", /CREATE TABLE IF NOT EXISTS public\.audit_events/.test(pack));
check("Coder 2 user_theme GRANT", /GRANT SELECT, INSERT, UPDATE ON public\.user_theme_preferences TO authenticator/.test(pack));
check("Coder 2 membership_tab GRANT", /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.membership_tab_permissions TO authenticator/.test(pack));

check("Coder 4 collection_promises GRANT S/I/U/D", /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.collection_promises TO authenticator/.test(pack));
check("Coder 4 collection_notes GRANT S/I/U/D", /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.collection_notes TO authenticator/.test(pack));
check("Coder 4 collection_task_follow_ups GRANT S/I/U/D", /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.collection_task_follow_ups TO authenticator/.test(pack));
check("Coder 4 collection_letter_types GRANT S/I/U", /GRANT SELECT, INSERT, UPDATE ON public\.collection_letter_types TO authenticator/.test(pack));
check("Coder 4 collection_letter_assignments GRANT S/I", /GRANT SELECT, INSERT ON public\.collection_letter_assignments TO authenticator/.test(pack));
check("Coder 4 collection_chase_pauses GRANT S/I/U", /GRANT SELECT, INSERT, UPDATE ON public\.collection_chase_pauses TO authenticator/.test(pack));
check("Coder 4 does not ENABLE RLS", !/ALTER TABLE .* ENABLE ROW LEVEL SECURITY/.test(pack) && /Do NOT ENABLE ROW LEVEL SECURITY/.test(pack));

check("Coder 1 GRANT only (no mike_reports CREATE in pack)", !/CREATE TABLE IF NOT EXISTS public\.mike_reports/.test(pack) && /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.mike_reports TO authenticator/.test(pack));
check("Ask Mike SKIP CREATE", !/CREATE TABLE IF NOT EXISTS public\.ask_mike_saved_prompts/.test(pack) && /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.ask_mike_saved_prompts TO authenticator/.test(pack));

check("Coder 3 nte_customer GRANT only (no CREATE)", /GRANT SELECT ON TABLE public\.nte_customer TO authenticator/.test(pack) && !/CREATE TABLE IF NOT EXISTS public\.nte_customer/.test(pack));
check("Coder 3 nte_contacts CIM password_hash REVOKE", /REVOKE SELECT \(password_hash\) ON public\.nte_contacts/.test(pack) && !/CREATE TABLE IF NOT EXISTS public\.nte_contacts/.test(pack));
check("pack notes ping Hermes if role is not authenticator", /PING HERMES if CRM_DATABASE_URL/.test(pack));
check("pack marked APPLIED", /APPLIED 2026-09-16/.test(pack));
check("Coder 3 crm_opportunities CREATE + S/I/U (no DELETE)", /CREATE TABLE IF NOT EXISTS public\.crm_opportunities/.test(pack) && /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_opportunities TO authenticator/.test(pack));
check("Coder 3 crm_quotes CREATE + S/I/U", /CREATE TABLE IF NOT EXISTS public\.crm_quotes/.test(pack));
check("Coder 3 crm_activities CREATE + S/I/U", /CREATE TABLE IF NOT EXISTS public\.crm_activities/.test(pack) && /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_activities TO authenticator/.test(pack));
check("Coder 3 crm_audit_events CREATE + S/I", /CREATE TABLE IF NOT EXISTS public\.crm_audit_events/.test(pack) && /GRANT SELECT, INSERT ON TABLE public\.crm_audit_events TO authenticator/.test(pack));
check("Coder 3 crm_prospects CREATE + S/I/U", /CREATE TABLE IF NOT EXISTS public\.crm_prospects/.test(pack) && /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_prospects TO authenticator/.test(pack));
check("applied pack never ALTER nte_*", !/\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?nte_/i.test(pack));
check("applied pack never CREATE nte_*", !/CREATE TABLE IF NOT EXISTS public\.nte_/.test(pack));

check("matrix Neon mismatch CLEARED + APPLIED", /mismatch CLEARED/.test(matrix) && /APPLIED 2026-09-16/.test(matrix) && /ep-holy-recipe-auab2r7a-pooler/.test(matrix));
check("matrix Coder 2 applied DML", /Coder 2 BI core/.test(matrix) && /morning_brief_send_log_id_seq/.test(matrix) && /\*\*DML OK\*\*/.test(matrix));
check("matrix Coder 4 Collections GRANTs + no RLS", /collection_promises/.test(matrix) && /RLS NOT enabled/.test(matrix));
check("matrix Coder 3 password_hash exception", /password_hash/.test(matrix) && /CIM lockdown/.test(matrix));
check("matrix ping Hermes if role differs", /Ping Hermes if `CRM_DATABASE_URL`/.test(matrix));
check("matrix skip-CREATE #163/#164 LIVE", /#163 LIVE/.test(matrix) && /#164 LIVE/.test(matrix) && !/#163 OPEN/.test(matrix) && !/#164 OPEN/.test(matrix));
check("matrix Coder 1 GRANT only", /GRANT only — no extra DDL/.test(matrix));
check("matrix Ask Mike SKIP CREATE", /SKIP CREATE/.test(matrix) && /ask_mike_saved_prompts/.test(matrix));

check(
  "matrix tenant product access",
  /tenant_product_access/.test(matrix) &&
    /Missing row \/ new tenant/.test(matrix) &&
    /Always \*\*BI \+ CRM \+ Collections\*\*/.test(matrix) &&
    /YB \+ MG seed/.test(matrix)
);
check(
  "productAccess.sql is BI-only seed + GRANT",
  /CREATE TABLE IF NOT EXISTS public\.tenant_product_access/.test(productSql) &&
    /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.tenant_product_access TO authenticator/.test(productSql) &&
    /Do NOT ALTER nte_\*/.test(productSql)
);
check(
  "productAccess master override + default BI only",
  /MASTER_PRODUCT_FLAGS/.test(productTs) &&
    /DEFAULT_TENANT_PRODUCT_FLAGS/.test(productTs) &&
    /crm: false/.test(productTs) &&
    /collections: false/.test(productTs)
);

check(
  "matrix crm_user_salesman roles",
  /crm_user_salesman/.test(matrix) &&
    /\*\*salesperson\*\*/.test(matrix) &&
    /\*\*manager\*\*/.test(matrix) &&
    /\*\*master\*\*/.test(matrix) &&
    /nte_so_h/.test(matrix)
);
check(
  "crmRoles lock salesperson/manager/master",
  /CRM_USER_ROLES = \["salesperson", "manager", "master"\]/.test(crmRoles) &&
    /Do NOT CREATE this table from the app/.test(crmRolesSql) &&
    /salesperson/.test(crmRolesDoc) &&
    /manager/.test(crmRolesDoc) &&
    /master/.test(crmRolesDoc)
);

check(
  "matrix and CRM schema ban commissions",
  /No commissions/.test(matrix) &&
    /do not add commission columns/.test(crmSchema) &&
    !/commission_pct|pay_split|spif/i.test(crmSchema)
);

check(
  "CRM email/calendar capture is additive on crm_* only",
  /crm_mailbox_connections/.test(crmSchema) &&
    /ADD COLUMN IF NOT EXISTS source/.test(crmSchema) &&
    /ADD COLUMN IF NOT EXISTS external_id/.test(crmSchema) &&
    /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.crm_mailbox_connections/.test(crmSchema) &&
    !/\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?nte_/i.test(crmSchema)
);

check(
  "matrix Collections logos + letterhead",
  /collection_customer_logos/.test(matrix) &&
    /collection_letterhead_settings/.test(matrix) &&
    /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.collection_customer_logos TO authenticator/.test(ownerSql) &&
    /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.collection_letterhead_settings TO authenticator/.test(ownerSql)
);

check(
  "matrix no NTE ALTER / no Hermes B2B",
  /No `NTE_\*` ALTER/.test(matrix) &&
    /No Hermes B2B/.test(matrix) &&
    /NEVER ADD COLUMN/.test(nteLock)
);

check(
  "matrix WebAppData only",
  /WebAppData only/.test(matrix) && /MCubed-BI\/WebAppData/.test(matrix)
);

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Permissions check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
