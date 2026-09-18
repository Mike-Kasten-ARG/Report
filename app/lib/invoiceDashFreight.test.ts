import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  freightDamage,
  freightDashWindows,
  freightGp,
  moneyPct,
  parseFreightCompare,
  parseFreightView,
  rankFreightCustomers,
  rankFreightEaters,
  shapeFreightCustomer,
  shapeFreightEater,
  shapeFreightEaters,
  shapeFreightHouse,
  shapeFreightSlice,
} from "./invoiceDashFreight";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("freight damage is under-recovered cost and never goes negative", function () {
  assert.equal(freightDamage(120, 80), 40);
  assert.equal(freightDamage(80, 120), 0);
  assert.equal(freightDamage(0, 50), 0);
  assert.equal(freightDamage(99.995, 80), 20);
  assert.equal(freightGp(80, 120), -40);
  assert.equal(freightGp(120, 80), 40);
  assert.equal(moneyPct(40, 800), 5);
  assert.equal(moneyPct(40, 0), 0);
});

test("house GP-by-freight shapes period vs prior including pts attributable to freight", function () {
  const house = shapeFreightHouse(
    { freightBilled: 1000, freightCost: 1400, underRecovery: 400, sales: 20000, gp: 5000, invoices: 10, invoicesWithCost: 6 },
    { freightBilled: 900, freightCost: 1000, underRecovery: 100, sales: 18000, gp: 4800, invoices: 8, invoicesWithCost: 5 }
  );
  assert.equal(house.current.freightGp, -400);
  assert.equal(house.current.freightGpPts, -2);
  assert.equal(house.current.underRecovery, 400);
  assert.equal(house.current.underRecoveryPts, 2);
  assert.equal(house.prior.freightGp, -100);
  assert.equal(house.delta.underRecovery, 300);
  assert.equal(house.delta.freightGp, -300);
  assert.equal(house.delta.freightGpPts, house.current.freightGpPts - house.prior.freightGpPts);
});

test("eaters drop zero-damage rows and rank worst damage first", function () {
  const worst = shapeFreightEater({
    invoice: "1002",
    cust: "2002",
    name: "Beta",
    freight_billed: 10,
    freight_cost: 90,
    salesman: "Lee",
    ship_via: "UPS",
    gp: 20,
    sales: 400,
  });
  const mid = shapeFreightEater({
    invoice: "1001",
    cust: "1001",
    name: "Acme",
    freightBilled: 50,
    freightCost: 80,
    salesman: "Pat",
    shipVia: "Our truck",
  });
  const recovered = shapeFreightEater({
    invoice: "1003",
    cust: "3003",
    name: "Covered",
    freight_billed: 40,
    freight_cost: 10,
  });
  assert.equal(recovered, null);
  assert.equal(worst && worst.damage, 80);
  const ranked = rankFreightEaters([mid, worst].filter(Boolean) as any);
  assert.deepEqual(
    ranked.map(function (row) {
      return row.invoice;
    }),
    ["1002", "1001"]
  );
  const customers = rankFreightCustomers(
    [
      shapeFreightCustomer({ cust: "A", name: "Acme", freight_billed: 10, freight_cost: 20 }),
      shapeFreightCustomer({ cust: "B", name: "Beta", freight_billed: 5, freight_cost: 55 }),
    ].filter(Boolean) as any
  );
  assert.equal(customers[0].cust, "B");
  assert.equal(customers[0].damage, 50);
  assert.equal(shapeFreightEaters([{ invoice: "9", freight_billed: 1, freight_cost: 1 }]).length, 0);
});

test("freight parsers default to eaters + MoM and honor chrome windows", function () {
  assert.equal(parseFreightView(""), "eaters");
  assert.equal(parseFreightView("customers"), "customers");
  assert.equal(parseFreightView("house"), "house");
  assert.equal(parseFreightCompare("yoy"), "yoy");
  assert.equal(parseFreightCompare(""), "mom");
  const now = new Date("2026-09-16T16:00:00Z");
  const mom = freightDashWindows("mom", 2026, 9, now);
  assert.equal(mom.currentStart, "2026-09-01");
  assert.equal(mom.priorStart, "2026-08-01");
  const yoy = freightDashWindows("yoy", 2026, null, now);
  assert.equal(yoy.vsLabel, "LYTD");
  assert.equal(yoy.currentStart, "2026-01-01");
});

test("Invoice Dash freight SQL stays on nte_invoice_h SELECT and chrome-first money parse", function () {
  const route = read("app/api/invoice/freight/route.ts");
  const page = read("app/invoice-dash/freight/page.tsx");
  const lib = read("app/lib/invoiceDashFreight.ts");
  assert.equal(route.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(route.indexOf("CREATE INDEX"), -1);
  assert.equal(/SELECT\s+\*\s+FROM\s+public\.nte_/i.test(route), false);
  assert.equal(route.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(route.indexOf("REPLACE(REPLACE(TRIM(h.frt)") >= 0, true);
  assert.equal(route.indexOf("REPLACE(REPLACE(TRIM(h.freight_cost)") >= 0, true);
  assert.equal(route.indexOf("REPLACE(REPLACE(TRIM(h.mdse_amt)") >= 0, true);
  assert.equal(route.indexOf("GREATEST(0,") >= 0, true);
  assert.equal(route.indexOf("INNER JOIN public.nte_invoice_d"), -1);
  assert.equal(route.indexOf("FROM public.nte_invoice_d ddim") >= 0, true);
  assert.equal(route.indexOf("ADD COLUMN"), -1);
  assert.equal(route.indexOf("ALTER TABLE"), -1);
  assert.equal(route.indexOf("hermes-b2b"), -1);
  assert.equal(route.indexOf("demoJson") >= 0, true);
  assert.equal(route.indexOf("requireApiTenant") >= 0, true);
  assert.equal(route.indexOf("TRIM(h.tenant_id::text)") >= 0, true);
  assert.equal(lib.indexOf("freightDamage") >= 0, true);
  assert.equal(page.indexOf("/api/invoice/freight") >= 0, true);
  assert.equal(page.indexOf("Freight eater") >= 0, true);
  assert.equal(page.indexOf("Customer freight eater") >= 0, true);
  assert.equal(page.indexOf("Overall GP changes by freight") >= 0, true);
  assert.equal(page.indexOf("useInvoiceQuery") >= 0, true);
});

test("Invoice Dash freight stays off CRM / Hermes / Prep-this-meeting files", function () {
  const owned = [
    "app/api/invoice/freight/route.ts",
    "app/invoice-dash/freight/page.tsx",
    "app/lib/invoiceDashFreight.ts",
  ];
  for (let i = 0; i < owned.length; i++) {
    const src = read(owned[i]);
    assert.equal(src.indexOf("hermes-b2b"), -1);
    assert.equal(src.indexOf("/api/crm/"), -1);
    assert.equal(src.indexOf("prep-this-meeting"), -1);
    assert.equal(src.indexOf("mikes360/customerVariance"), -1);
  }
  const tabs = read("app/lib/nav/tabs.ts");
  assert.equal(tabs.indexOf('{ name: "Freight", path: "/invoice-dash/freight" }') >= 0, true);
  const ask = read("app/lib/askTools.ts");
  assert.equal(ask.indexOf("get_invoice_freight") >= 0, true);
  assert.equal(ask.indexOf("/api/invoice/freight") >= 0, true);
});

test("blank freight cost does not invent house damage", function () {
  const slice = shapeFreightSlice({ freightBilled: 250, freightCost: 0, sales: 5000, gp: 900 });
  assert.equal(slice.underRecovery, 0);
  assert.equal(slice.freightGp, 250);
  assert.equal(slice.freightGpPts, 5);
});
