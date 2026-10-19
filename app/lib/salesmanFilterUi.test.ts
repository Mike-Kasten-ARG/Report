import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SALESMAN_ALL_LABEL,
  SALESMAN_ALL_MINE_LABEL,
  displaySalesmanSelection,
  formatSalesmanOptionLabel,
  invoiceSalesmanDrillValue,
  salesmanCodeForOverlay,
  isReadOnlySalesmanFilter,
  isSalesmanUserType,
  normalizeSalesmanOptions,
  parseSalesmanCsv,
  parseSalesmanSearchParam,
  pruneSalesmanSelection,
  salesmanAllOptionLabel,
  serializeSalesmanParam,
  writeSalesmanSearchParam,
} from "./salesmanFilterUi";

test("salesmanFilterUi stays browser-safe (no node:async_hooks)", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "salesmanFilterUi.ts"), "utf8");
  assert.doesNotMatch(src, /async_hooks/);
});

test("invoiceSalesmanDrillValue prefers codes over the display name", function () {
  assert.equal(
    invoiceSalesmanDrillValue({ salesman: "SHLOMO BRAVER", slsmanCodes: ["SB", "SB2"] }),
    "SB,SB2"
  );
  assert.equal(invoiceSalesmanDrillValue({ salesman: "SHLOMO BRAVER" }), "SHLOMO BRAVER");
  assert.equal(invoiceSalesmanDrillValue({ slsman_codes: "SB, SB2", label: "SHLOMO BRAVER" }), "SB,SB2");
  assert.equal(
    invoiceSalesmanDrillValue({ salesman: "Fourteen", slsmanCodes: ["14"], tenantTag: "cpg" }),
    "cpg:14"
  );
  assert.equal(invoiceSalesmanDrillValue({ salesman: "Fourteen", tenant_tag: "bf" }), "bf:Fourteen");
  assert.equal(serializeSalesmanParam(["cpg:14", "bf:18"]), "cpg:14,bf:18");
  assert.deepEqual(parseSalesmanSearchParam(new URLSearchParams("salesman=cpg:14,bf:18")), ["cpg:14", "bf:18"]);
  assert.equal(formatSalesmanOptionLabel({ value: "cpg:14", label: "CPG – 14 · Fourteen" }), "CPG – 14 · Fourteen");
  assert.equal(salesmanCodeForOverlay("cpg:14"), "14");
});

test("parseSalesmanCsv accepts CSV and drops all/empty/dupes", function () {
  assert.deepEqual(parseSalesmanCsv("CT,H"), ["CT", "H"]);
  assert.deepEqual(parseSalesmanCsv("CT, H, CT"), ["CT", "H"]);
  assert.deepEqual(parseSalesmanCsv("all"), []);
  assert.deepEqual(parseSalesmanCsv(""), []);
  assert.deepEqual(parseSalesmanCsv(["CT", "all", "H"]), ["CT", "H"]);
});

test("parseSalesmanSearchParam accepts CSV or repeated params", function () {
  assert.deepEqual(parseSalesmanSearchParam(new URLSearchParams("salesman=CT,H")), ["CT", "H"]);
  assert.deepEqual(parseSalesmanSearchParam(new URLSearchParams("salesman=CT&salesman=H")), ["CT", "H"]);
  assert.deepEqual(parseSalesmanSearchParam(new URLSearchParams("salesman=all")), []);
  assert.deepEqual(parseSalesmanSearchParam(new URLSearchParams("")), []);
});

test("serializeSalesmanParam writes CSV and omits All / All mine", function () {
  assert.equal(serializeSalesmanParam(["CT", "H"]), "CT,H");
  assert.equal(serializeSalesmanParam("CT, H"), "CT,H");
  assert.equal(serializeSalesmanParam(["all"]), null);
  assert.equal(serializeSalesmanParam([]), null);
  assert.equal(serializeSalesmanParam(""), null);
  const params = new URLSearchParams("year=2024&salesman=76");
  writeSalesmanSearchParam(params, ["CT", "H"]);
  assert.equal(params.get("salesman"), "CT,H");
  writeSalesmanSearchParam(params, []);
  assert.equal(params.get("salesman"), null);
  writeSalesmanSearchParam(params, ["all"]);
  assert.equal(params.get("salesman"), null);
});

test("All vs All mine follows session user type", function () {
  assert.equal(isSalesmanUserType("salesman"), true);
  assert.equal(isSalesmanUserType("tenant_admin"), false);
  assert.equal(isSalesmanUserType("master"), false);
  assert.equal(salesmanAllOptionLabel("salesman"), SALESMAN_ALL_MINE_LABEL);
  assert.equal(salesmanAllOptionLabel("tenant_admin"), SALESMAN_ALL_LABEL);
  assert.equal(salesmanAllOptionLabel(undefined), SALESMAN_ALL_LABEL);
  assert.equal(salesmanAllOptionLabel("master"), SALESMAN_ALL_LABEL);
  assert.equal(salesmanAllOptionLabel("demo"), SALESMAN_ALL_LABEL);
});

test("salesman option labels show name plus Inform code", function () {
  assert.equal(formatSalesmanOptionLabel({ value: "CT", label: "Chris Thompson" }), "Chris Thompson (CT)");
  assert.equal(formatSalesmanOptionLabel({ value: "H", label: "H" }), "H");
  assert.equal(formatSalesmanOptionLabel({ value: "76", label: "Pat Lee (76)" }), "Pat Lee (76)");
  assert.equal(formatSalesmanOptionLabel("CT"), "CT");
});

test("normalizeSalesmanOptions accepts salesmanOptions or code strings", function () {
  assert.deepEqual(
    normalizeSalesmanOptions([
      { value: "CT", label: "Chris" },
      { value: "CT", label: "dup" },
      { value: "H", label: "Hank" },
      "76",
    ]),
    [
      { value: "CT", label: "Chris" },
      { value: "H", label: "Hank" },
      { value: "76", label: "76" },
    ]
  );
});

test("salesmen with exactly one code are read-only; admins stay multi-select", function () {
  assert.equal(
    isReadOnlySalesmanFilter({ userType: "salesman", assignedCodes: ["CT"], options: [{ value: "CT" }] }),
    true
  );
  assert.equal(
    isReadOnlySalesmanFilter({
      userType: "salesman",
      assignedCodes: ["CT", "H"],
      options: [{ value: "CT" }, { value: "H" }],
    }),
    false
  );
  assert.equal(
    isReadOnlySalesmanFilter({ userType: "salesman", assignedCodes: [], options: [{ value: "CT" }] }),
    true
  );
  assert.equal(
    isReadOnlySalesmanFilter({ userType: "tenant_admin", assignedCodes: [], options: [{ value: "CT" }] }),
    false
  );
});

test("displaySalesmanSelection uses All / All mine or option labels", function () {
  const options = [
    { value: "CT", label: "Chris" },
    { value: "H", label: "Hank" },
  ];
  assert.equal(displaySalesmanSelection([], options, "All mine"), "All mine");
  assert.equal(displaySalesmanSelection(["CT"], options, "All"), "Chris");
  assert.equal(displaySalesmanSelection(["CT", "H"], options, "All"), "2 reps");
});

test("salesman trigger label uses option label only (never label + raw code)", function () {
  const options = [
    { value: "CT", label: "Chaim Tabak (CT)" },
    { value: "H", label: "Hank (H)" },
  ];
  assert.equal(displaySalesmanSelection(["CT"], options, "All"), "Chaim Tabak (CT)");
  assert.equal(displaySalesmanSelection(["H"], options, "All"), "Hank (H)");

  const demoLabel = "Reese Dalton (MSHRG)";
  const demoOptions = [{ value: "CT", label: demoLabel }];
  assert.equal(displaySalesmanSelection(["CT"], demoOptions, "All"), demoLabel);
  assert.doesNotMatch(displaySalesmanSelection(["CT"], demoOptions, "All"), /\bCT\b/);

  assert.equal(displaySalesmanSelection(["ZZ"], options, "All"), "ZZ");
  assert.equal(displaySalesmanSelection(["CT", "H"], options, "All"), "2 reps");
  assert.equal(displaySalesmanSelection([], options, "All"), "All");
  assert.equal(displaySalesmanSelection([], options, "All mine"), "All mine");
});

test("pruneSalesmanSelection drops foreign tenant pairs once options load", function () {
  const cpgOptions = [
    { value: "02", label: "Ed Coots" },
    { value: "44", label: "Ellen Mayes" },
  ];
  assert.deepEqual(pruneSalesmanSelection(["cpg:44", "bf:18", "44"], cpgOptions), ["44"]);
  assert.deepEqual(pruneSalesmanSelection(["bf:14", "bf:18"], cpgOptions), []);
  assert.deepEqual(pruneSalesmanSelection(["02", "44"], cpgOptions), ["02", "44"]);
  assert.deepEqual(pruneSalesmanSelection(["cpg:44"], []), []);
  assert.deepEqual(pruneSalesmanSelection([], cpgOptions), []);
});

test("sidebar salesman filter uses the shared SalesmanFilter component", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const sidebar = readFileSync(join(here, "../components/SidebarFilters.tsx"), "utf8");
  assert.match(sidebar, /SalesmanFilter/);
  assert.doesNotMatch(sidebar, /title=\"Salesman\"/);
  const controls = readFileSync(join(here, "../components/OpenOrderControls.tsx"), "utf8");
  assert.doesNotMatch(controls, /title=\"Salesman\"/);
});

test("sidebar invalidates salesman options as soon as the tenant changes", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const sidebar = readFileSync(join(here, "../components/Sidebar.tsx"), "utf8");
  const filter = readFileSync(join(here, "../components/SalesmanFilter.tsx"), "utf8");
  assert.match(sidebar, /filterListsTenant !== selectedFilterTenantId/);
  assert.match(sidebar, /setSalesmen\(\[\]\)/);
  assert.match(sidebar, /filtersFetchSeq/);
  assert.match(sidebar, /seq !== filtersFetchSeq\.current/);
  assert.match(sidebar, /cache: "no-store"/);
  assert.match(sidebar, /pruneSalesmanSelection/);
  assert.match(sidebar, /salesmenCatalogTenant/);
  assert.doesNotMatch(filter, /shown\.push\(\{ value: selected/);
});
