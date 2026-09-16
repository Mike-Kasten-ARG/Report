#!/usr/bin/env node
import { dirname, join } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { readFileSync } from "fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function load(rel) {
  return import(pathToFileURL(join(root, rel)).href);
}

const tabs = readFileSync(join(root, "app/lib/nav/tabs.ts"), "utf8");
const actions = readFileSync(join(root, "app/lib/audit/actions.ts"), "utf8");
const checks = [];

function check(name, ok, detail) {
  checks.push({ name: name, ok: !!ok, detail: detail || "" });
}

check("nav section", /MIKES_REPORT_BUILDER_TAB_ID/.test(tabs) && /mikes-report-builder/.test(tabs));
check("audit create", /REPORT_CREATE/.test(actions) && /report\.create/.test(actions));
check("audit update", /REPORT_UPDATE/.test(actions));
check("audit export", /EXPORT_REPORT_PDF/.test(actions) && /report\.export/.test(actions));

const templates = await load("app/lib/reports/templates.ts");
const layout = await load("app/lib/reports/layout.ts");
const pdf = await load("app/lib/reports/composePdf.ts");
const list = templates.listReportTemplates();
check("four templates", list.length >= 4, list.map(function (t) { return t.id; }).join(", "));

const filters = { year: "all", month: "all", salesman: "all", branch: "all" };
for (let i = 0; i < list.length; i++) {
  const doc = templates.buildTemplateDoc(list[i].id);
  check("template " + list[i].id, !!(doc && doc.pages && doc.pages[0] && doc.pages[0].blocks.length));
  const pages = layout.layoutReport(doc, {}, filters);
  const buf = pdf.buildReportPdf(pages);
  const head = buf.slice(0, 5).toString("utf8");
  check("pdf " + list[i].id, head === "%PDF-" && pages.length >= 1, head + " pages=" + pages.length);
}

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Report builder check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
