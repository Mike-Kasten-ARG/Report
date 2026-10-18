import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  overlayCustomerName,
  overlaySalesmanName,
  overlayVendorName,
  resolveInformCustomer,
  resolveInformVendor,
  resolveInformWriter,
  DEMO_UNKNOWN_VENDOR,
} from "./overlay";
import {
  collectDistinctCustomerPairs,
  collectDistinctLabels,
  resolveDemoPurchasingFields,
} from "./resolveIdentityFilter";

const src = readFileSync(join(process.cwd(), "app/lib/demo/resolveIdentityFilter.ts"), "utf8");

test("Demo reverse-map SQL is unbounded DISTINCT with ORDER BY and no NTE DDL", function () {
  assert.match(src, /SELECT DISTINCT/);
  assert.match(src, /TRIM\(h\.cust_num\) as cust_num/);
  assert.match(src, /as name/);
  assert.match(src, /ORDER BY 1/);
  assert.doesNotMatch(src, /LIMIT\s+\d+/i);
  assert.match(src, /\$\{companyTag\}/);
  assert.doesNotMatch(src, /ALTER\s+TABLE/i);
  assert.doesNotMatch(src, /CREATE\s+TABLE/i);
  assert.match(src, /sessionDemoEnabled/);
  assert.match(src, /collectDistinctCustomerPairs/);
  assert.match(src, /loadVendorCandidates/);
  assert.match(src, /MAIN\.VNAME/);
  assert.match(src, /nte_accounting_open_ap/);
  assert.match(src, /nte_accounting_payments_ap/);
  assert.match(src, /resolveDemoArQuery/);
});

test("reverse-map finds a disguised writer/customer past the old 400/4000 caps", function () {
  const buriedWriter = "CHAIM KLEIN";
  const writerFake = overlaySalesmanName(buriedWriter);
  const writers: { label: string }[] = [];
  for (let i = 0; i < 600; i++) {
    const label = "Writer " + i;
    if (overlaySalesmanName(label) === writerFake) continue;
    writers.push({ label: label });
  }
  writers.push({ label: buriedWriter });
  const writerLabels = collectDistinctLabels([writers]);
  assert.equal(writerLabels.length > 400, true);
  assert.equal(resolveInformWriter(writerFake, writerLabels), buriedWriter);

  const buriedCustomer = "PINNACLEELECTRIC";
  const customerFake = overlayCustomerName(buriedCustomer);
  const customers: { label: string }[] = [];
  for (let i = 0; i < 4200; i++) {
    const label = "Cust " + i;
    if (overlayCustomerName(label) === customerFake) continue;
    customers.push({ label: label });
  }
  customers.push({ label: buriedCustomer });
  const customerLabels = collectDistinctLabels([customers.slice(0, 4000), customers.slice(4000)]);
  assert.equal(customerLabels.length > 4000, true);
  assert.equal(resolveInformCustomer(customerFake, customerLabels), buriedCustomer);
  assert.equal(resolveInformCustomer(buriedCustomer, customerLabels), buriedCustomer);

  const pairCust = "0000189";
  const pairName = "M.R. ELECTRIC";
  const pairAlias = overlayCustomerName(pairCust);
  const pairRows = [
    { cust_num: pairCust, name: pairName },
    { cust_num: "0001002", name: "A2K ELECTRIC" },
  ];
  const pairs = collectDistinctCustomerPairs([pairRows]);
  assert.equal(pairs[0].custNum, pairCust);
  assert.equal(pairs[0].name, pairName);
  assert.notEqual(pairAlias, overlayCustomerName(pairName));
  assert.equal(resolveInformCustomer(pairAlias, pairs), pairName);
  assert.equal(resolveInformCustomer(pairAlias, [pairName]), pairAlias);
});

test("purchasing reverse-map maps disguised vendor/buyer back; real vendor is unknown", function () {
  const realVendor = "EATONCORPORATION";
  const realBuyer = "Gary Lemberg";
  const mapped = resolveDemoPurchasingFields(
    { vendor: overlayVendorName(realVendor), buyer: overlaySalesmanName(realBuyer) },
    { vendors: [realVendor, "3M"], buyers: [realBuyer, "Lee"] }
  );
  assert.equal(mapped.vendor, realVendor);
  assert.equal(mapped.buyer, realBuyer);
  const realVendorIn = resolveDemoPurchasingFields(
    { vendor: realVendor, buyer: realBuyer },
    { vendors: [realVendor], buyers: [realBuyer] }
  );
  assert.equal(realVendorIn.vendor, DEMO_UNKNOWN_VENDOR);
  assert.equal(realVendorIn.buyer, realBuyer);
  assert.equal(
    resolveDemoPurchasingFields({ vendor: "02641" }, { vendors: [realVendor] }).vendor,
    "02641"
  );
});

test("AP-only vendor aliases invert against the AP name set", function () {
  const apOnly = ["AETNA", "AFC WIRE/ AD", "ALL STAR LIGHTING"];
  assert.equal(resolveInformVendor(overlayVendorName("AETNA"), apOnly), "AETNA");
  assert.equal(resolveInformVendor("AETNA", apOnly), DEMO_UNKNOWN_VENDOR);
  assert.equal(resolveInformVendor("02641", apOnly), "02641");
});
