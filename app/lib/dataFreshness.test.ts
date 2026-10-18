import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  FRESHNESS_DOMAINS,
  FRESHNESS_STALE_HOURS,
  FRESHNESS_TZ,
  formatNyLabel,
  isoStamp,
  isFreshClock,
  isStaleLoad,
  isWatermarkTableName,
  listWatermarkTables,
  loadDataFreshness,
  makeStamp,
  pickFallbackColumn,
  pickLoadColumn,
  pickWatermarkStampColumn,
  quoteIdent,
  quoteRelation,
  relativeFromNow,
  freshnessSourceLabel,
  sourceRef,
  summarizeSource,
  type FreshnessQueryFn,
} from "./dataFreshness";
import { NAV_SECTIONS, SETTINGS_TAB_ID, canAccessTab } from "./nav/tabs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("quoteIdent doubles embedded quotes", function () {
  assert.equal(quoteIdent("loaded_at"), '"loaded_at"');
  assert.equal(quoteIdent('weird"col'), '"weird""col"');
  assert.equal(quoteRelation("nte_invoice_h"), 'public."nte_invoice_h"');
  assert.equal(sourceRef("nte_inventory_value", "loaded_at"), 'public."nte_inventory_value"."loaded_at"');
});

test("watermark table names match ETL metadata and skip domain facts", function () {
  assert.equal(isWatermarkTableName("nte_sync_log"), true);
  assert.equal(isWatermarkTableName("etl_watermark"), true);
  assert.equal(isWatermarkTableName("inform_load_log"), true);
  assert.equal(isWatermarkTableName("job_log"), true);
  assert.equal(isWatermarkTableName("sync_job"), true);
  assert.equal(isWatermarkTableName("nte_invoice_h"), false);
  assert.equal(isWatermarkTableName("nte_inventory_value"), false);
  assert.equal(isWatermarkTableName("nte_accounting_open_ar"), false);
  assert.deepEqual(listWatermarkTables(["nte_invoice_h", "etl_watermark", "nte_po_h"]), ["etl_watermark"]);
});

test("load and fallback columns prefer known Inform extract aliases", function () {
  assert.equal(pickLoadColumn(["inv_date", "loaded_at", "tenant_id"]), "loaded_at");
  assert.equal(pickLoadColumn(["EXTRACT_TS", "po_date"]), "EXTRACT_TS");
  assert.equal(pickLoadColumn(["inv_date"]), null);
  assert.equal(pickWatermarkStampColumn(["table_name", "finished_at"]), "finished_at");
  assert.equal(pickFallbackColumn(["invoice_num", "invoice_date"], ["invoice_date"]), "invoice_date");
});

test("book-through stamps repair year 2206 and never claim a date after review", function () {
  const now = new Date("2026-09-19T16:00:00.000Z");
  assert.equal(isoStamp("2206-07-21", now), "2006-07-21");
  assert.equal(isoStamp("07/21/06", now), "2006-07-21");
  assert.equal(isoStamp("2026-09-22", now), "2026-09-19");
  const ap = makeStamp({
    value: "2206-07-21",
    kind: "as-of",
    source: 'MAX(public."nte_accounting_open_ap"."invoice_date")',
    now: now,
  });
  assert.equal(ap && ap.iso, "2006-07-21");
  assert.match(ap && ap.nyLabel ? ap.nyLabel : "", /2006/);
  assert.doesNotMatch(ap && ap.nyLabel ? ap.nyLabel : "", /2206/);
  const future = makeStamp({
    value: "2026-09-22",
    kind: "as-of",
    source: 'MAX(public."nte_invoice_h"."inv_date")',
    now: now,
  });
  assert.equal(future && future.iso, "2026-09-19");
});

test("America/New_York labels and relative clocks", function () {
  assert.equal(FRESHNESS_TZ, "America/New_York");
  assert.equal(FRESHNESS_STALE_HOURS, 24);
  const iso = "2026-09-16T06:12:00.000Z";
  const label = formatNyLabel(iso, "load");
  assert.match(label, /Sep/);
  assert.match(label, /2026/);
  assert.match(label, /2:12/);
  assert.equal(formatNyLabel("2026-09-15", "as-of"), "as of Tue, Sep 15, 2026");
  const now = new Date("2026-09-16T10:12:00.000Z");
  assert.equal(relativeFromNow(iso, now), "4 hours ago");
  assert.equal(isStaleLoad(iso, now), false);
  assert.equal(isFreshClock(iso, now), true);
  assert.equal(isStaleLoad(iso, new Date("2026-09-17T06:13:00.000Z")), true);
  assert.equal(isFreshClock(iso, new Date("2026-09-17T06:13:00.000Z")), false);
  assert.equal(isStaleLoad("2026-09-15", now), true);
  assert.equal(isFreshClock("2026-09-15", now), false);
  assert.equal(isFreshClock(iso, new Date("2026-09-17T12:12:00.000Z")), false);
  assert.equal(isStaleLoad(iso, new Date("2026-09-17T12:12:00.000Z")), true);
});

test("freshnessSourceLabel maps warehouse sources to customer books", function () {
  assert.equal(freshnessSourceLabel('MAX(public."nte_invoice_h"."inv_date")'), "Invoices");
  assert.equal(freshnessSourceLabel("nte_so_h"), "Sales orders");
  assert.equal(freshnessSourceLabel("nte_inventory_value"), "Inventory");
  assert.equal(freshnessSourceLabel('MAX(public."nte_sync_log"."loaded_at")'), "Sync");
  assert.equal(freshnessSourceLabel('MAX(public."mystery_table"."loaded_at")'), "");
});

test("key domains cover invoices AR inventory without inventing a BI customer field", function () {
  const ids = FRESHNESS_DOMAINS.map(function (d) {
    return d.id;
  });
  assert.deepEqual(ids.slice(0, 5), ["invoices", "ar", "ap", "inventory", "open-orders"]);
  assert.equal(ids.indexOf("customers"), -1);
  const invoices = FRESHNESS_DOMAINS[0];
  assert.deepEqual(invoices.tables, ["nte_invoice_h"]);
  assert.deepEqual(invoices.fallbackColumns, ["inv_date"]);
  const inventory = FRESHNESS_DOMAINS[3];
  assert.ok(inventory.tables.indexOf("nte_inventory_value") >= 0);
  assert.equal(
    JSON.stringify(FRESHNESS_DOMAINS).indexOf("nte_customer"),
    -1
  );
});

test("loadDataFreshness prefers a watermark table when information_schema finds one", async function () {
  const query: FreshnessQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [{ table_name: "nte_sync_log" }, { table_name: "nte_invoice_h" }, { table_name: "nte_inventory_value" }];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_sync_log", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_sync_log", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "inv_date", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_inventory_value", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_inventory_value", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("nte_sync_log") >= 0) return [{ stamp: "2026-09-16T06:05:00.000Z" }];
    if (text.indexOf("nte_invoice_h") >= 0 && text.indexOf("loaded_at") >= 0) return [{ stamp: "2026-09-16T06:00:00.000Z" }];
    if (text.indexOf("nte_invoice_h") >= 0 && text.indexOf("inv_date") >= 0) return [{ stamp: "2026-09-15" }];
    if (text.indexOf("nte_inventory_value") >= 0) return [{ stamp: "2026-09-16T06:02:00.000Z" }];
    return [];
  };
  const report = await loadDataFreshness({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-16T12:00:00.000Z"),
  });
  assert.equal(report.sourceMode, "watermark");
  assert.equal(report.overall && report.overall.kind, "watermark");
  assert.equal(report.overall && report.overall.source, 'MAX(public."nte_sync_log"."loaded_at")');
  assert.match(report.sourceSummary, /Last successful sync/);
  assert.doesNotMatch(report.sourceSummary, /nte_/i);
  const invoices = report.domains.find(function (row) {
    return row.id === "invoices";
  });
  assert.equal(invoices && invoices.stamp && invoices.stamp.kind, "load");
  assert.equal(invoices && invoices.asOf && invoices.asOf.kind, "as-of");
});

test("loadDataFreshness falls back to MAX(loaded_at) then MAX(inv_date)", async function () {
  const query: FreshnessQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [{ table_name: "nte_invoice_h" }, { table_name: "nte_accounting_open_ar" }, { table_name: "nte_inventory_value" }];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_invoice_h", column_name: "inv_date", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_accounting_open_ar", column_name: "invoice_date", data_type: "text" },
        { table_name: "nte_accounting_open_ar", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_accounting_open_ar", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_inventory_value", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_inventory_value", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("nte_invoice_h") >= 0) return [{ stamp: "2026-09-15" }];
    if (text.indexOf("nte_accounting_open_ar") >= 0 && text.indexOf("loaded_at") >= 0) {
      return [{ stamp: "2026-09-16T06:10:00.000Z" }];
    }
    if (text.indexOf("nte_inventory_value") >= 0) return [{ stamp: "2026-09-16T06:08:00.000Z" }];
    return [];
  };
  const report = await loadDataFreshness({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-16T08:00:00.000Z"),
  });
  assert.equal(report.sourceMode, "load-column");
  assert.equal(report.overall && report.overall.source, 'MAX(public."nte_accounting_open_ar"."loaded_at")');
  const invoices = report.domains.find(function (row) {
    return row.id === "invoices";
  });
  assert.equal(invoices && invoices.stamp && invoices.stamp.kind, "as-of");
  assert.equal(invoices && invoices.stamp && invoices.stamp.source, 'MAX(public."nte_invoice_h"."inv_date")');
  const customers = report.domains.find(function (row) {
    return row.id === "customers";
  });
  assert.equal(customers, undefined);
});

test("as-of-only extracts do not invent watermark tables", async function () {
  const query: FreshnessQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) return [{ table_name: "nte_invoice_h" }];
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_invoice_h", column_name: "inv_date", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("inv_date") >= 0) return [{ stamp: "2026-09-15" }];
    throw new Error("unexpected table " + text);
  };
  const report = await loadDataFreshness({ companyTag: "yb", query: query, now: new Date("2026-09-16T12:00:00.000Z") });
  assert.equal(report.sourceMode, "as-of-fallback");
  assert.equal(report.stale, true);
  assert.match(report.sourceSummary, /Latest book date from Invoices/);
  assert.doesNotMatch(report.sourceSummary, /inv_date|nte_/i);
  assert.equal(report.overall && report.overall.nyLabel.indexOf("as of") >= 0, true);
});

test("book-through calendar dates are never Fresh even when they equal review day", async function () {
  const query: FreshnessQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) return [{ table_name: "nte_invoice_h" }];
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_invoice_h", column_name: "inv_date", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("inv_date") >= 0) return [{ stamp: "2026-09-19" }];
    throw new Error("unexpected table " + text);
  };
  const now = new Date("2026-09-19T16:00:00.000Z");
  const report = await loadDataFreshness({ companyTag: "yb", query: query, now: now });
  assert.equal(report.sourceMode, "as-of-fallback");
  assert.equal(report.stale, true);
  assert.equal(isFreshClock(report.overall && report.overall.iso, now), false);
});

test("summarizeSource stays Y&B / MCubed and never Hermes", function () {
  const stamp = makeStamp({
    value: "2026-09-16T06:00:00.000Z",
    kind: "load",
    source: 'MAX(public."nte_inventory_value"."loaded_at")',
    now: new Date("2026-09-16T08:00:00.000Z"),
  });
  const text = summarizeSource({
    sourceMode: "load-column",
    overall: stamp,
    domains: [
      {
        id: "inventory",
        label: "Inventory",
        stamp: stamp,
        asOf: null,
        missing: false,
        note: "",
      },
    ],
  });
  assert.match(text, /Latest load time from Inventory/);
  assert.doesNotMatch(text, /nte_inventory_value|Hermes/i);
});

test("Workspace nav includes Data freshness for every tenant session", function () {
  const workspace = NAV_SECTIONS.find(function (section) {
    return section.id === SETTINGS_TAB_ID;
  });
  if (!workspace) throw new Error("missing Workspace section");
  assert.deepEqual(
    workspace.subtabs.map(function (tab) {
      return tab.name;
    }),
    ["Themes", "Data Freshness", "Audit Trail", "Help"]
  );
  assert.equal(workspace.href, "/settings/themes");
  assert.equal(workspace.tenantAlways, true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: [] }, SETTINGS_TAB_ID), true);
  assert.equal(canAccessTab({ isMaster: true, allowedTabs: [] }, SETTINGS_TAB_ID), true);
});

test("Data freshness page is chrome-first and the API is Workspace-gated", function () {
  const page = read("app/settings/freshness/page.tsx");
  const client = read("app/settings/freshness/DataFreshnessClient.tsx");
  const api = read("app/api/settings/freshness/route.ts");
  const lib = read("app/lib/dataFreshness.ts");
  assert.match(page, /Chrome-first/);
  assert.match(page, /DataFreshnessClient/);
  assert.match(page, /Data freshness/);
  assert.match(page, /Import Health/);
  assert.doesNotMatch(page, /loadDataFreshness/);
  assert.doesNotMatch(page, /getSql/);
  assert.match(client, /IMPORT_HEALTH_API_PATH/);
  assert.match(client, /IMPORT_HEALTH_UI_MOCK/);
  assert.match(client, /sample import-health data/);
  assert.match(client, /Last updated/);
  assert.match(client, /Reconciliation/);
  assert.match(client, /Retry import health/);
  assert.match(client, /Filter domains by status/);
  assert.match(client, /Filter reconciliation checks/);
  assert.match(client, /import-health-last-fail/);
  assert.match(client, /import-health-products/);
  assert.match(client, /import-health-product-bi/);
  assert.match(client, /import-health-product-crm/);
  assert.match(page, /Ask Mike BI/);
  assert.match(page, /Ask Mike CRM/);
  assert.match(client, /UiEmpty/);
  assert.match(api, /loadImportHealthPage/);
  assert.match(api, /toImportHealthUiPayload/);
  assert.doesNotMatch(api, /mock:\s*true/);
  assert.doesNotMatch(page + client, /Hermes/i);
  assert.match(api, /requireApiSessionTab\("settings"\)/);
  assert.match(api, /tenantDisplayLabel/);
  assert.match(lib, /information_schema/);
  assert.match(lib, /loaded_at/);
  assert.match(lib, /sqlDate/);
  assert.match(lib, /America\/New_York/);
  assert.doesNotMatch(lib, /CREATE TABLE/);
});
