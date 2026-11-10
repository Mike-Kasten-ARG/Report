import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isVoidedInvoiceNumber, shapeVoidedReport, VOIDED_INVOICE_SQL } from "./voidedInvoices";

function sqlTemplatesFromSource(source: string) {
  const out: string[] = [];
  const re = /sql`([\s\S]*?)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) out.push(match[1]);
  return out;
}

const raw = {
  window: { startDate: "2026-01-01", endDate: "2026-11-09", vsLabel: "LYTD", asOf: "2026-11-09" },
  kpis: {
    voidedCount: 2,
    voidedMdse: 100,
    voidedGp: 40,
    customers: 1,
    allCount: 10,
    allMdse: 1000,
    currentMdse: 80,
    previousMdse: 40,
    currentCount: 2,
    previousCount: 1,
  },
  monthly: [{ yearmonth: "2026-01", current: 100, prior: 40 }],
  topCustomers: [{ label: "Acme", value: 100, custNum: "0004113" }],
  topSalesmen: [{ label: "Ada", value: 100 }],
  riseCustomers: [{ label: "Acme", current: 400, prior: 100, custNum: "0004113" }],
  riseSalesmen: [{ label: "Ada", current: 100, prior: 40 }],
  catalogCustomers: ["Acme", "Acme"],
};

test("voided invoice numbers are the ones whose suffix is V", function () {
  assert.equal(isVoidedInvoiceNumber("262433V"), true);
  assert.equal(isVoidedInvoiceNumber("262433v"), true);
  assert.equal(isVoidedInvoiceNumber(" 262433V "), true);
  assert.equal(isVoidedInvoiceNumber("262433"), false);
  assert.equal(isVoidedInvoiceNumber("V262433"), false);
  assert.equal(isVoidedInvoiceNumber(""), false);
  assert.equal(isVoidedInvoiceNumber(null), false);
});

test("voided report keeps share of the book and scales merchandise", function () {
  const plain = shapeVoidedReport(raw, null);
  assert.equal(plain.kpis.voidedCount, 2);
  assert.equal(plain.kpis.voidedMdse, 100);
  assert.equal(plain.kpis.avgVoided, 50);
  assert.equal(plain.kpis.pctOfInvoices, 0.2);
  assert.equal(plain.kpis.pctOfMdse, 0.1);
  assert.equal(plain.kpis.gpPct, 40);
  assert.equal(plain.kpis.mdseTrend, "+100% vs LYTD");
  assert.equal(plain.kpis.mdseTrendUp, true);
  assert.equal(plain.kpis.allMdse, 1000);
  assert.equal(plain.monthly[0].current, 100);
  assert.equal(plain.monthly[0].prior, 40);
  assert.equal(plain.topCustomers[0].label, "Acme");
  assert.equal(plain.windows.asOf, "2026-11-09");
  assert.deepEqual(plain.catalogs.customers, ["Acme"]);
  assert.equal(plain.needsAttention[0].title, "Acme");
  assert.equal(plain.needsAttention[0].customer, "Acme");
  assert.equal(plain.needsAttention.length, 1);

  const scaled = shapeVoidedReport(raw, {
    window: { salesFactor: 2, gpFactor: 2, gpPct: 40 },
    ytd: { salesFactor: 2 },
    lytd: { salesFactor: 2 },
  });
  assert.equal(scaled.kpis.voidedMdse, 200);
  assert.equal(scaled.kpis.voidedGp, 80);
  assert.equal(scaled.kpis.avgVoided, 100);
  assert.equal(scaled.kpis.allMdse, 2000);
  assert.equal(scaled.kpis.pctOfInvoices, 0.2);
  assert.equal(scaled.monthly[0].current, 200);
  assert.equal(scaled.monthly[0].prior, 80);
  assert.equal(scaled.topSalesmen[0].value, 200);
  assert.equal(scaled.needsAttention[0].title, "Acme");
  assert.equal(scaled.kpis.mdseTrend, "+100% vs LYTD");
});

test("voided queries keep the V suffix and the share query counts the whole window", function () {
  const source = readFileSync("app/lib/voidedInvoices.ts", "utf8");
  const templates = sqlTemplatesFromSource(source);
  const share = templates.filter(function (sql) {
    return sql.indexOf("all invoices in the window") >= 0;
  });
  const voided = templates.filter(function (sql) {
    return sql.indexOf(VOIDED_INVOICE_SQL) >= 0;
  });
  assert.equal(templates.length, 9);
  assert.equal(share.length, 1);
  assert.equal(share[0].indexOf(VOIDED_INVOICE_SQL), -1);
  assert.equal(voided.length, 8);
  assert.equal(templates[0].indexOf("LOWER(${customer})") >= 0, true);
});

test("invoice drilldown can limit rows to invoice numbers ending in V", function () {
  const source = readFileSync("app/lib/loadInvoiceDrilldown.ts", "utf8");
  const templates = sqlTemplatesFromSource(source);
  const flagged = templates.filter(function (sql) {
    return sql.indexOf(VOIDED_INVOICE_SQL) >= 0;
  });
  assert.ok(templates.length >= 6);
  assert.equal(flagged.length, templates.length);
});
