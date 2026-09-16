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
const vercel = read("vercel.json");
const schemaSql = read("app/lib/mom/schema.sql");
const schemaTs = read("app/lib/mom/schema.ts");
const capture = read("app/lib/mom/capture.ts");
const freeze = read("app/lib/mom/freeze.ts");
const run = read("app/lib/mom/run.ts");
const store = read("app/lib/mom/store.ts");
const cron = read("app/api/cron/mom-snapshots/route.ts");
const api = read("app/api/mom/snapshots/route.ts");
const preview = read("app/api/mom/snapshots/preview/route.ts");
const ui = read("app/components/MomDashboard.tsx");
const arPage = read("app/ar-ap-dash/ar-mom/page.tsx");
const apPage = read("app/ar-ap-dash/ap-mom/page.tsx");
const invPage = read("app/inventory-dash/mom/page.tsx");

check("AR MoM nav", /name: "AR MoM"/.test(tabs) && /\/ar-ap-dash\/ar-mom/.test(tabs));
check("AP MoM nav", /name: "AP MoM"/.test(tabs) && /\/ar-ap-dash\/ap-mom/.test(tabs));
check("Inventory MoM nav", /path: "\/inventory-dash\/mom"/.test(tabs));
check("API permission gate by section", /pathMatchesPrefix\(path, "\/api\/mom"\)/.test(tabs) && /section === "inventory"/.test(tabs));
check("audit capture", /MOM_SNAPSHOT_CAPTURE/.test(actions) && /mom\.snapshot\.capture/.test(actions));
check("cron after nightly", /\/api\/cron\/mom-snapshots/.test(vercel) && /0 11 \* \* \*/.test(vercel));
check("schema tenant/section/month unique", /UNIQUE \(tenant_id, section, month_key\)/.test(schemaSql));
check("ensure schema", /CREATE TABLE IF NOT EXISTS public.mom_snapshots/.test(schemaTs));
check("probe before ddl", /SELECT 1 FROM public.mom_snapshots LIMIT 0/.test(schemaTs));
check("reuse AR/AP KPI APIs", /getArOpen/.test(capture) && /getApPaid/.test(capture));
check("reuse inventory builders", /buildOverview/.test(capture) && /buildLacking/.test(capture));
check("freeze not parallel metrics", /openBalance/.test(freeze) && /shortValue/.test(freeze));
check("auto + backfill", /shouldAutoCapture/.test(run) && /"backfill"/.test(run) && /captureKind: "backfill"/.test(api));
check("no overwrite", /ON CONFLICT \(tenant_id, section, month_key\) DO NOTHING/.test(store));
check("cron auth", /CRON_SECRET/.test(cron));
check("session tab gate", /tabIdForMomSection/.test(api) && /canAccessTab/.test(api));
check("preview image route", /image\/svg\+xml/.test(preview));
check("month picker + backfill UI", /Capture current as this month/.test(ui) && /Month/.test(ui));
check("AR/AP/Inventory pages", /section="ar"/.test(arPage) && /section="ap"/.test(apPage) && /section="inventory"/.test(invPage));
check("stays off predictive", !/from "\.\.\/predictive/.test(capture) && !/from "\.\.\/lib\/predictive/.test(ui));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("MoM snapshots check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
