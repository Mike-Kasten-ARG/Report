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
const canvasUi = read("app/components/reports/ReportCanvas.tsx");
const layoutSrc = read("app/lib/reports/layout.ts");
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
check("one-pager compact letter layout", /isExecutiveOnePager/.test(layoutSrc) && /compact: isExecutiveOnePager\(doc\)/.test(layoutSrc));
check("one-pager table body 8pt and paginates", /const bodySize = 8/.test(layoutSrc) && !/bodySize = cur\.compact \? 7/.test(layoutSrc) && !/paintedRows\.length = keep/.test(layoutSrc));
check("export page count before pdf", /report-export-page-count/.test(studioUi) && /exportPageCountLabel/.test(studioUi) && studioUi.indexOf("report-export-page-count") < studioUi.indexOf("Export PDF"));
check("preview page count", /report-preview-page-count/.test(canvasUi) && /exportPageCountLabel/.test(canvasUi));
check("template sales", /id: "sales-flash"/.test(templates));
check("template ar", /id: "ar-collection"/.test(templates));
check("template purchasing", /id: "purchasing-open-book"/.test(templates));
check("pdf writer", /export function buildReportPdf/.test(pdf));
check("studio route", /ReportList/.test(listPage));
check("schema owner + tenant", /created_by text NOT NULL/.test(schemaSql) && /tenant_id uuid NOT NULL/.test(schemaSql));
check("schema share opt-in", /shared boolean NOT NULL DEFAULT false/.test(schemaSql));
check("list owner scoped", /listReports\(\s*tenantId: string,\s*userId: string/.test(schemaTs));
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
check("archive instead of immediate delete", /archived: true/.test(reportApi) && /permanent/.test(reportApi) && /Archive/.test(listUi));
check("unique report names", /uniqueReportName/.test(schemaTs) && /uniqueReportName/.test(read("app/lib/reports/names.ts")));
check("doc hygiene fields no SQL alter", /archived\?: boolean/.test(types) && /templateId\?: string/.test(types) && !/ALTER TABLE/.test(schemaTs) && !/ALTER TABLE/.test(schemaSql));
check("draft helper", /isDraftDoc/.test(read("app/lib/reports/normalize.ts")));
check("reuse empty untitled", /findReusableEmpty/.test(listApi) && /Resume blank draft|Untitled report/.test(listUi));
check("autosave indicator", /Autosaved/.test(studioUi) && /Unsaved/.test(studioUi));
check("empty leave confirm", /This report is still empty/.test(studioUi) && /beforeunload/.test(studioUi));
check("last opened sort", /sorted by last opened/.test(listUi) && /markReportOpened/.test(studioUi));
check("lastOpenedAt on list items", /lastOpenedAt: string \| null/.test(types));
check("opens attached without ALTER mike_reports", /openedAtMapSafe/.test(schemaTs) && !/ALTER TABLE/.test(schemaTs) && !/ALTER TABLE/.test(schemaSql));
check("GET marks last opened", /markOpenedSafe/.test(reportApi));
check("thumbnails", /ReportThumb/.test(listUi));
const datatable = read("app/components/DataTable.tsx");
check("table search", /Search this table/.test(datatable));
check("table column chooser", /Columns/.test(datatable) && /hidden/.test(datatable));
check("table sticky header", /sticky top-0/.test(datatable));
check("table page size", /pageSizeOptions/.test(datatable));
check("table export view vs all", /Export view/.test(datatable) && /Export all/.test(datatable));
check("table saved views", /Save view/.test(datatable));
check("table filtered totals", /filtered/.test(datatable) && /sumColumn/.test(datatable));
check("no ugly --0 money", /formatSignedMoney/.test(read("app/lib/formatSigned.ts")) && /hasUglyNegative/.test(read("app/lib/formatSigned.ts")));
check("blank cells no null literals", /displayCell/.test(datatable) && /displayCell/.test(read("app/lib/reports/format.ts")));
check("stale badges on table + builder", /DataStaleBadge/.test(datatable) && /DataStaleBadge/.test(listUi) && /DataStaleBadge/.test(studioUi));
check("demo name overlay on resolve", /demoPayload/.test(read("app/lib/reports/resolve.ts")));
check("freshness badge api open", /\/api\/freshness/.test(tabs));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Report builder check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
