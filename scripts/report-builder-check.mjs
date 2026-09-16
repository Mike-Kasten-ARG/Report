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

check("nav section", /MIKES_REPORT_BUILDER_TAB_ID/.test(tabs) && /\/mikes-report-builder/.test(tabs));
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
check("list hides other drafts", /created_by = \$\{owner\} OR shared IS TRUE/.test(schemaTs));
check("write owner only", /created_by = \$\{owner\}/.test(schemaTs) && /forWrite/.test(schemaTs));
check("types ownership fields", /ownerUsername/.test(types) && /shared: boolean/.test(types) && /mine: boolean/.test(types));
check("api stamps userId", /userId: scoped\.tenant\.userId/.test(listApi) && /shared: false/.test(listApi));
check("api owner writes", /scoped\.tenant\.userId/.test(reportApi) && /Only the owner can change this report/.test(reportApi));
check("ui your reports", /Your reports/.test(listUi) && /Shared with this tenant/.test(listUi));
check("ui share opt-in", /Share with tenant/.test(studioUi) && /Copy to mine/.test(studioUi));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Report builder check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
