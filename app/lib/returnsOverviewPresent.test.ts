import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEMO_UNKNOWN_CUSTOMER,
  overlayCustomerFilterAlias,
  overlayCustomerName,
  overlaySku,
  resolveInformCustomer,
} from "./demo/overlay";
import { presentReturnsOverview } from "./returnsOverviewPresent";

const REAL_CUSTOMERS = [
  "A ELECTRICAL SUPPLY CORP",
  "A2K ELECTRIC",
  "AJSM SERVICES INC",
  "SHELBY ELECTRICAL",
  "PINNACLEELECTRIC",
  "CONTACTPLUS",
  "SHELBYELECTRICAL",
  "NET POWERELECTRICCORP",
  "M.R. ELECTRIC",
];

function overviewPayload() {
  const attention = [];
  for (let i = 0; i < 4; i++) {
    const label = REAL_CUSTOMERS[i];
    attention.push({
      id: "customer-" + label,
      title: label,
      detail: "Return $ 4,400 vs 800 LYTD",
      href: "/returns-dash/lines?customer=" + encodeURIComponent(label),
      value: 3600 - i,
    });
  }
  const topCustomers = [];
  for (let i = 4; i < REAL_CUSTOMERS.length; i++) {
    topCustomers.push({ label: REAL_CUSTOMERS[i], value: 9000 - i * 100 });
  }
  return {
    catalogs: { customers: REAL_CUSTOMERS.slice(), products: ["WH-100", "STELPRO-100"] },
    topCustomers: topCustomers,
    topProducts: [{ label: "WH-100", value: 12 }],
    needsAttention: attention,
    kpis: { returnSales: 4400, grossSales: 88000 },
    partial: "slices",
  };
}

test("Returns overview server presenter hides real names in titles, charts, and hrefs", function () {
  const input = overviewPayload();
  const original = JSON.parse(JSON.stringify(input));
  const off = presentReturnsOverview(input, false);
  assert.deepEqual(off, original);
  assert.equal(off.needsAttention[0].title, "A ELECTRICAL SUPPLY CORP");

  const view = presentReturnsOverview(input, true);
  assert.deepEqual(input, original);
  const dump = JSON.stringify(view);
  for (let i = 0; i < REAL_CUSTOMERS.length; i++) {
    assert.equal(dump.indexOf(REAL_CUSTOMERS[i]), -1, REAL_CUSTOMERS[i] + " leaked");
  }
  assert.equal(view.topCustomers[0].label, overlayCustomerName("PINNACLEELECTRIC"));
  assert.equal(view.topCustomers[0].value, 8600);
  assert.equal(view.needsAttention[0].title, overlayCustomerName("A ELECTRICAL SUPPLY CORP"));
  assert.equal(view.kpis.returnSales, 4400);
  assert.equal(view.catalogs.customers[0], overlayCustomerFilterAlias("A ELECTRICAL SUPPLY CORP"));
  assert.equal(view.catalogs.products[1], overlaySku("STELPRO-100"));
  assert.equal(String(view.catalogs.products[1]).indexOf("STELPRO"), -1);
});

test("disguised Needs Attention href still reverse-maps for the lines drill-down", function () {
  const input = overviewPayload();
  const view = presentReturnsOverview(input, true);
  const href = String(view.needsAttention[0].href);
  assert.equal(href.indexOf("A%20ELECTRICAL") < 0 && href.indexOf("A ELECTRICAL") < 0, true);
  const qs = href.slice(href.indexOf("?") + 1).replace(/\+/g, " ");
  const fake = new URLSearchParams(qs).get("customer") || "";
  const decoded = decodeURIComponent(fake);
  assert.equal(decoded, overlayCustomerFilterAlias("A ELECTRICAL SUPPLY CORP"));
  assert.equal(resolveInformCustomer(decoded, REAL_CUSTOMERS), "A ELECTRICAL SUPPLY CORP");
  assert.equal(resolveInformCustomer("A ELECTRICAL SUPPLY CORP", REAL_CUSTOMERS), DEMO_UNKNOWN_CUSTOMER);
});

test("Returns presenter is idempotent including href names and salesman fields", function () {
  const realCustomer = "A ELECTRICAL SUPPLY CORP";
  const realWriter = "CHAIM KLEIN";
  const realSalesman = "Gary Lemberg";
  const input = {
    catalogs: { customers: [realCustomer], writers: [realWriter] },
    topCustomers: [{ label: "PINNACLEELECTRIC", salesman: realSalesman, value: 12 }],
    needsAttention: [
      {
        id: "customer-" + realCustomer,
        title: realCustomer,
        salesman: realSalesman,
        writer: realWriter,
        href:
          "/returns-dash/lines?customer=" +
          encodeURIComponent(realCustomer) +
          "&writer=" +
          encodeURIComponent(realWriter),
        value: 100,
      },
    ],
  };
  const once = presentReturnsOverview(input, true);
  const twice = presentReturnsOverview(once, true);
  assert.deepEqual(twice, once);
  assert.equal(twice.needsAttention[0].href, once.needsAttention[0].href);
  assert.equal(twice.needsAttention[0].salesman, once.needsAttention[0].salesman);
  assert.equal(twice.needsAttention[0].writer, once.needsAttention[0].writer);
  assert.equal(twice.topCustomers[0].salesman, once.topCustomers[0].salesman);
  assert.equal(twice.catalogs.writers[0], once.catalogs.writers[0]);
  assert.notEqual(once.needsAttention[0].salesman, realSalesman);
  assert.notEqual(once.needsAttention[0].writer, realWriter);
  assert.equal(String(once.needsAttention[0].href).indexOf(realCustomer), -1);
  assert.equal(String(once.needsAttention[0].href).indexOf(realWriter), -1);
  assert.equal(String(once.needsAttention[0].href).indexOf(encodeURIComponent(realCustomer)), -1);
  assert.equal(String(once.needsAttention[0].href).indexOf(encodeURIComponent(realWriter)), -1);
});

test("Returns overview loading uses filling, not the empty customer copy", function () {
  const page = readFileSync(join(process.cwd(), "app/returns-dash/overview/page.tsx"), "utf8");
  assert.match(page, /filling/);
  assert.match(page, /dashSliceSectionState/);
  assert.match(page, /loading=\{customerState === "loading"\}/);
  assert.match(page, /loading=\{monthlyState === "loading"\}/);
  assert.match(page, /slicesFailed/);
  const drill = readFileSync(join(process.cwd(), "app/lib/loadReturnsDrilldown.ts"), "utf8");
  assert.match(drill, /resolveDemoReturnsQuery/);
});

test("Returns overview loaders present through the Demo session overlay", function () {
  const lib = readFileSync(join(process.cwd(), "app/lib/returnsLib.ts"), "utf8");
  const core = readFileSync(join(process.cwd(), "app/lib/returnsOverviewCore.ts"), "utf8");
  const page = readFileSync(join(process.cwd(), "app/returns-dash/overview/page.tsx"), "utf8");
  const present = readFileSync(join(process.cwd(), "app/lib/returnsOverviewPresent.ts"), "utf8");
  assert.match(lib, /presentReturnsOverviewForSession/);
  assert.match(core, /presentReturnsOverviewForSession/);
  assert.match(page, /applyDemoOverlay/);
  assert.match(page, /useDemoMode/);
  assert.match(present, /sessionDemoEnabled/);
  assert.match(present, /sessionDemoCompanyTag/);
  assert.match(present, /warmDemoIdentityCandidates/);
  assert.doesNotMatch(present, /loadVendorCandidates\(null\)/);
  assert.doesNotMatch(present, /loadCustomerCandidates\(null\)/);
  assert.doesNotMatch(lib, /ALTER\s+TABLE/i);
  assert.doesNotMatch(core, /ALTER\s+TABLE/i);
  assert.doesNotMatch(present, /ALTER\s+TABLE/i);
});
