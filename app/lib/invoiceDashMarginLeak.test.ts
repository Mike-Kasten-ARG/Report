import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  costLeak,
  discountLeak,
  freightLeak,
  houseGpRatio,
  marginLeakDashWindows,
  parseMarginLeakCompare,
  parseMarginLeakView,
  rankMarginLeakCustomers,
  rankMarginLeakInvoices,
  shapeMarginLeakCustomer,
  shapeMarginLeakHouse,
  shapeMarginLeakInvoice,
  shapeMarginLeakInvoices,
  totalDamage,
} from "./invoiceDashMarginLeak";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("freight leak matches #251 and never goes negative", function () {
  assert.equal(freightLeak(120, 80), 40);
  assert.equal(freightLeak(80, 120), 0);
  assert.equal(freightLeak(0, 50), 0);
  assert.equal(freightLeak(99.995, 80), 20);
});

test("discount leak is header misc credit only — positive misc is not a leak", function () {
  assert.equal(discountLeak(-310.73), 310.73);
  assert.equal(discountLeak(25), 0);
  assert.equal(discountLeak(0), 0);
});

test("cost leak is GP shortfall vs house merchandise GP% and shows components", function () {
  const houseRatio = houseGpRatio(1953, 10000);
  assert.equal(Math.round(houseRatio * 10000) / 10000, 0.1953);
  assert.equal(costLeak(1000, 100, houseRatio), 95.3);
  assert.equal(costLeak(1000, 300, houseRatio), 0);
  assert.equal(costLeak(0, 0, houseRatio), 0);
  assert.equal(houseGpRatio(50, 0), 0);
  assert.equal(costLeak(400, -20, 0), 20);
});

test("total damage sums freight + discount + cost", function () {
  assert.equal(totalDamage(40, 10, 95.3), 145.3);
  assert.equal(totalDamage(0, 0, 0), 0);
});

test("house leak slice shapes period vs prior including component deltas", function () {
  const house = shapeMarginLeakHouse(
    {
      freightLeak: 400,
      discountLeak: 200,
      costLeak: 800,
      sales: 20000,
      cost: 16000,
      gp: 4000,
      invoices: 10,
      invoicesWithLeak: 7,
    },
    {
      freightLeak: 100,
      discountLeak: 50,
      costLeak: 500,
      sales: 18000,
      cost: 14000,
      gp: 4000,
      invoices: 8,
      invoicesWithLeak: 4,
    }
  );
  assert.equal(house.current.totalDamage, 1400);
  assert.equal(house.current.gpPct, 20);
  assert.equal(house.current.houseGpPct, 20);
  assert.equal(house.prior.totalDamage, 650);
  assert.equal(house.delta.totalDamage, 750);
  assert.equal(house.delta.freightLeak, 300);
  assert.equal(house.delta.discountLeak, 150);
  assert.equal(house.delta.costLeak, 300);
});

test("invoices drop zero-damage rows and rank worst total first", function () {
  const worst = shapeMarginLeakInvoice({
    invoice: "1002",
    cust: "2002",
    name: "Beta",
    freight_leak: 10,
    discount_leak: 20,
    cost_leak: 80,
    salesman: "Lee",
    gp: 20,
    sales: 400,
    cost: 380,
  });
  const mid = shapeMarginLeakInvoice({
    invoice: "1001",
    cust: "1001",
    name: "Acme",
    freightLeak: 30,
    discountLeak: 0,
    costLeak: 10,
    salesman: "Pat",
  });
  const clean = shapeMarginLeakInvoice({
    invoice: "1003",
    cust: "3003",
    name: "Covered",
    freight_leak: 0,
    discount_leak: 0,
    cost_leak: 0,
  });
  assert.equal(clean, null);
  assert.equal(worst && worst.totalDamage, 110);
  const ranked = rankMarginLeakInvoices([mid, worst].filter(Boolean) as any);
  assert.deepEqual(
    ranked.map(function (row) {
      return row.invoice;
    }),
    ["1002", "1001"]
  );
  const customers = rankMarginLeakCustomers(
    [
      shapeMarginLeakCustomer({ cust: "A", name: "Acme", freight_leak: 10, discount_leak: 0, cost_leak: 5 }),
      shapeMarginLeakCustomer({ cust: "B", name: "Beta", freight_leak: 5, discount_leak: 40, cost_leak: 10 }),
    ].filter(Boolean) as any
  );
  assert.equal(customers[0].cust, "B");
  assert.equal(customers[0].totalDamage, 55);
  assert.equal(shapeMarginLeakInvoices([{ invoice: "9", freight_leak: 0, discount_leak: 0, cost_leak: 0 }]).length, 0);
});

test("margin leak parsers default to invoices + MoM and honor chrome windows", function () {
  assert.equal(parseMarginLeakView(""), "invoices");
  assert.equal(parseMarginLeakView("customers"), "customers");
  assert.equal(parseMarginLeakView("house"), "house");
  assert.equal(parseMarginLeakCompare("yoy"), "yoy");
  assert.equal(parseMarginLeakCompare(""), "mom");
  const now = new Date("2026-09-16T16:00:00Z");
  const mom = marginLeakDashWindows("mom", 2026, 9, now);
  assert.equal(mom.currentStart, "2026-09-01");
  assert.equal(mom.priorStart, "2026-08-01");
  const yoy = marginLeakDashWindows("yoy", 2026, null, now);
  assert.equal(yoy.vsLabel, "LYTD");
  assert.equal(yoy.currentStart, "2026-01-01");
});

test("Invoice Dash margin leak SQL stays on nte_invoice_h SELECT and chrome-first money parse", function () {
  const route = read("app/api/invoice/margin-leak/route.ts");
  const page = read("app/invoice-dash/margin-leak/page.tsx");
  const lib = read("app/lib/invoiceDashMarginLeak.ts");
  assert.equal(route.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(route.indexOf("CREATE INDEX"), -1);
  assert.equal(/SELECT\s+\*\s+FROM\s+public\.nte_/i.test(route), false);
  assert.equal(route.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(route.indexOf("REPLACE(REPLACE(TRIM(h.frt)") >= 0, true);
  assert.equal(route.indexOf("REPLACE(REPLACE(TRIM(h.freight_cost)") >= 0, true);
  assert.equal(route.indexOf("REPLACE(REPLACE(TRIM(h.misc_chg)") >= 0, true);
  assert.equal(route.indexOf("REPLACE(REPLACE(TRIM(h.mdse_amt)") >= 0, true);
  assert.equal(route.indexOf("REPLACE(REPLACE(TRIM(h.inv_net_cost)") >= 0, true);
  assert.equal(route.indexOf("REPLACE(REPLACE(TRIM(h.gp_dollar)") >= 0, true);
  assert.equal(route.indexOf("GREATEST(0,") >= 0, true);
  assert.equal(route.indexOf("INNER JOIN public.nte_invoice_d"), -1);
  assert.equal(route.indexOf("FROM public.nte_invoice_d ddim") >= 0, true);
  assert.equal(route.indexOf("ADD COLUMN"), -1);
  assert.equal(route.indexOf("ALTER TABLE"), -1);
  assert.equal(route.indexOf("hermes-b2b"), -1);
  assert.equal(route.indexOf('d."UNIT.PR"'), -1);
  assert.equal(route.indexOf("FROM public.nte_invoice_d d "), -1);
  assert.equal(route.indexOf("demoJson") >= 0, true);
  assert.equal(route.indexOf("requireApiTenant") >= 0, true);
  assert.equal(route.indexOf("TRIM(h.tenant_id::text)") >= 0, true);
  assert.equal(lib.indexOf("freightLeak") >= 0, true);
  assert.equal(lib.indexOf("discountLeak") >= 0, true);
  assert.equal(lib.indexOf("costLeak") >= 0, true);
  assert.equal(lib.indexOf("UNIT.PR is Inform C-price") >= 0, true);
  assert.equal(page.indexOf("/api/invoice/margin-leak") >= 0, true);
  assert.equal(page.indexOf("Margin leak") >= 0, true);
  assert.equal(page.indexOf("useInvoiceQuery") >= 0, true);
});

test("Invoice Dash margin leak stays off CRM / Hermes and does not rewrite freight pack", function () {
  const owned = [
    "app/api/invoice/margin-leak/route.ts",
    "app/invoice-dash/margin-leak/page.tsx",
    "app/lib/invoiceDashMarginLeak.ts",
  ];
  for (let i = 0; i < owned.length; i++) {
    const src = read(owned[i]);
    assert.equal(src.indexOf("hermes-b2b"), -1);
    assert.equal(src.indexOf("/api/crm/"), -1);
    assert.equal(src.indexOf("prep-this-meeting"), -1);
    assert.equal(src.indexOf("mikes360/customerVariance"), -1);
    assert.equal(src.indexOf("cursor/bi-why-down"), -1);
  }
  const freightRoute = read("app/api/invoice/freight/route.ts");
  const freightPage = read("app/invoice-dash/freight/page.tsx");
  assert.equal(freightRoute.indexOf("margin-leak"), -1);
  assert.equal(freightPage.indexOf("margin-leak"), -1);
  const tabs = read("app/lib/nav/tabs.ts");
  assert.equal(tabs.indexOf('{ name: "Freight", path: "/invoice-dash/freight" }') >= 0, true);
  assert.equal(tabs.indexOf('{ name: "Margin Leak", path: "/invoice-dash/margin-leak" }') >= 0, true);
  const ask = read("app/lib/askTools.ts");
  assert.equal(ask.indexOf("get_invoice_margin_leak") >= 0, true);
  assert.equal(ask.indexOf("/api/invoice/margin-leak") >= 0, true);
  assert.equal(ask.indexOf("get_invoice_freight") >= 0, true);
});
