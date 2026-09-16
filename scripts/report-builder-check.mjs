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

const tabs = read("app/lib/nav/tabs.ts");
const actions = read("app/lib/audit/actions.ts");
const templates = read("app/lib/reports/templates.ts");
const pdf = read("app/lib/reports/composePdf.ts");
const listPage = read("app/mikes-report-builder/page.tsx");
const schemaSql = read("app/lib/reports/schema.sql");
const schemaTs = read("app/lib/reports/schema.ts");
const types = read("app/lib/reports/types.ts");
const listApi = read("app/api/reports/route.ts");
const reportApi = read("app/api/reports/[id]/route.ts");
const listUi = read("app/components/reports/ReportList.tsx");
const studioUi = read("app/components/reports/ReportStudio.tsx");
const csv = read("app/lib/reports/exportCsv.ts");
const sendMail = read("app/lib/reports/sendMail.ts");
const schedule = read("app/lib/reports/schedule.ts");
const vercel = read("vercel.json");
const cron = read("app/api/cron/report-mail/route.ts");
const exportApi = read("app/api/reports/[id]/export/route.ts");

check("nav section", /MIKES_REPORT_BUILDER_TAB_ID/.test(tabs) && /\/mikes-report-builder/.test(tabs));
check("nav parent Mike's Builder", /name: "Mike's Builder"/.test(tabs) && /MIKES_BUILDER_TAB_ID/.test(tabs) && !/name: "Mike's Report Builder"/.test(tabs));
check("nav child Report Builder", /MIKES_BUILDER_REPORT_SUBTAB/.test(tabs) && /path: "\/mikes-report-builder"/.test(tabs));
check("nav is parent not leaf", /subtabs: MIKES_BUILDER_SUBTABS/.test(tabs) && /mikesBuilderPathPrefixes/.test(tabs));
check("list heading", /Mike&apos;s Builder/.test(listUi) && /<h1[^>]*>Report Builder<\/h1>/.test(listUi) && !/Mike&apos;s Report Builder/.test(listUi));
check("csv product name", /Mike's Builder/.test(csv) && !/Mike's Report Builder/.test(csv));
check("grantable default-on", /GRANTABLE_NAV = NAV_SECTIONS.filter/.test(tabs));
check("audit create", /REPORT_CREATE/.test(actions) && /report\.create/.test(actions));
check("audit update", /REPORT_UPDATE/.test(actions) && /report\.update/.test(actions));
check("audit export", /EXPORT_REPORT_PDF/.test(actions) && /report\.export/.test(actions));
check("template executive", /id: "executive-one-pager"/.test(templates));
check("template sales", /id: "sales-flash"/.test(templates));
check("template ar", /id: "ar-collection"/.test(templates));
check("template purchasing", /id: "purchasing-open-book"/.test(templates));
check("pdf writer", /export function buildReportPdf/.test(pdf));
check("studio route", /ReportList/.test(listPage));
check("schema owner + tenant", /created_by text NOT NULL/.test(schemaSql) && /tenant_id uuid NOT NULL/.test(schemaSql));
check("schema share opt-in", /shared boolean NOT NULL DEFAULT false/.test(schemaSql));
check("list owner scoped", /listReports\(tenantId: string, userId: string\)/.test(schemaTs));
check("list hides other drafts", /created_by = \$\{owner\} OR r\.shared IS TRUE/.test(schemaTs) || /created_by = \$\{owner\} OR shared IS TRUE/.test(schemaTs));
check("write owner only", /created_by = \$\{owner\}/.test(schemaTs) && /forWrite/.test(schemaTs));
check("types ownership fields", /ownerUsername/.test(types) && /shared: boolean/.test(types) && /mine: boolean/.test(types));
check("api stamps userId", /userId: scoped\.tenant\.userId/.test(listApi) && /shared: false/.test(listApi));
check("api owner writes", /scoped\.tenant\.userId/.test(reportApi) && /Only the owner can change this report/.test(reportApi));
check("ui your reports", /Your reports/.test(listUi) && /Shared with this tenant/.test(listUi));
check("ui share opt-in", /Share with tenant/.test(studioUi) && /Copy to mine/.test(studioUi));
check("rerun live", /renderLiveReport/.test(read("app/lib/reports/render.ts")) && /Run live/.test(studioUi));
check("on screen preview", /On screen/.test(listUi) && /On screen/.test(studioUi));
check("csv export", /export function buildReportCsv/.test(csv) && /format === "csv"/.test(exportApi));
check("pdf export still", /EXPORT_REPORT_PDF/.test(exportApi));
check("email schedule schema", /mike_report_schedules/.test(schemaSql) && /attach_csv/.test(schemaSql));
check("schema grants", /GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_reports TO authenticator/.test(schemaSql));
check("probe before ddl", /to_regclass/.test(schemaTs) && /information_schema\.tables/.test(schemaTs));
check("skip create when present", /if \(hasReports && hasSchedules && hasSendLog\) return/.test(schemaTs));
check("create only when missing", /if \(!hasReports\)/.test(schemaTs) && /if \(!hasSchedules\)/.test(schemaTs) && /if \(!hasSendLog\)/.test(schemaTs));
check("schedule ensure no create", /ensureReportsSchema\(\)/.test(schedule) && !/CREATE TABLE IF NOT EXISTS public\.mike_report_schedules/.test(schedule));
check("email send + cron", /sendSavedReportMail/.test(sendMail) && /runScheduledReportMail/.test(cron) && /report-mail/.test(vercel));
check("audit email", /REPORT_EMAIL_SEND/.test(actions) && /REPORT_SCHEDULE_SAVE/.test(actions) && /EXPORT_REPORT_CSV/.test(actions));
check("schedule owner only", /forWrite: true/.test(schedule));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Report builder check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
