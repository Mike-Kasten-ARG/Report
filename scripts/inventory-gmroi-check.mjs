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
const lib = read("app/lib/inventoryLib.ts");
const ratios = read("app/lib/inventoryRatios.ts");
const query = read("app/lib/inventoryQuery.ts");
const api = read("app/api/inventory/gmroi/route.ts");
const page = read("app/inventory-dash/gmroi/page.tsx");
const overview = read("app/inventory-dash/overview/page.tsx");
const charts = read("app/components/GmroiCharts.tsx");
const chartLib = read("app/lib/gmroiChart.ts");
const ask = read("app/lib/askTools.ts");
const evalSrc = read("app/lib/askEval.ts");
const drill = read("app/lib/loadInventoryDrilldown.ts");
const pkg = read("package.json");

check("nav subtab", /name: "GMROI \/ Turns"/.test(tabs) && /\/inventory-dash\/gmroi/.test(tabs));
check("stays on inventory-dash tab", /apiPrefixes: \["\/api\/inventory"\]/.test(tabs));
check("API tenant + export audit", /requireApiTenant/.test(api) && /EXPORT_INVENTORY_GMROI/.test(api));
check("audit action registered", /EXPORT_INVENTORY_GMROI/.test(actions) && /export\.inventory_gmroi/.test(actions));
check("reuses inventory bundle", /loadInventoryBundle/.test(api) && /buildGmroi/.test(api));
check("GP from LINE.NET.GP$", /LINE\.NET\.GP\$/.test(lib));
check("turns formula documented", /52\s*\/\s*12/.test(ratios) && /LINE\.EXT/.test(query));
check("GMROI formula documented", /LINE\.NET\.GP\$/.test(query) && /annualizedGmroi/.test(ratios));
check("distinct from GL YTD GMROI", /GL Dash GMROI/.test(query));
check("page filters + export + dig-in", /ExportButtons/.test(page) && /dash: "inventory"/.test(page) && /FilterMultiSelect/.test(page));
check("overview surfaces GMROI", /gmroiByRank/.test(overview) && /metric: "gmroi"/.test(overview));
check("highest/lowest SKU bars", /GmroiSkuBars/.test(page) && /toSkuBarRows/.test(page) && /tone="high"/.test(page) && /tone="low"/.test(page));
check("rank GMROI chart on GMROI + Overview", /GmroiRankGroupChart/.test(page) && /GmroiRankGroupChart/.test(overview));
check("SKU bars use independent domain + rank labels", /gmroiDomain/.test(chartLib) && /axisLabel/.test(chartLib) && /skuBarFill/.test(charts));
check("rank chart is grouped horizontal bars", /layout="vertical"/.test(charts) && /Uniform Demand/.test(charts) && /Variable Demand/.test(charts));
check("Ask Mike tool", /get_inventory_gmroi/.test(ask) && /get_inventory_gmroi/.test(evalSrc));
check("drilldown grain", /metric === "gmroi"/.test(drill));
check("ratio unit tests wired", /inventoryRatios\.test\.ts/.test(pkg) && /gmroiChart\.test\.ts/.test(pkg));
check("stays off predictive", !/from "\.\/predictive/.test(lib) && !/from "\.\.\/lib\/predictive/.test(page));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Inventory GMROI check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
