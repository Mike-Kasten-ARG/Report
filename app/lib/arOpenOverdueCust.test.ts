import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { collapseArOpenCatalog } from "./arQuery";
import {
  clipCombinedLabel,
  combinedCustomerChartLabel,
  withRowTenant,
} from "./combinedChartLabel";
import { applyDemoOverlay, overlayCustomerName } from "./demo/overlay";

type OpenInvoice = {
  tenant: string;
  invoice: string;
  cust_num: string;
  cust_nm: string | null;
  shipto: string;
  balance: number;
  overdue: boolean;
};

type OverdueBar = {
  tenant: string;
  cust: string;
  name: string;
  count: number;
  total: number;
};

const INVOICES: OpenInvoice[] = [
  {
    tenant: "bf",
    invoice: "BF-1",
    cust_num: "1001",
    cust_nm: "Shared Co",
    shipto: "00000001",
    balance: 40,
    overdue: true,
  },
  {
    tenant: "bf",
    invoice: "BF-2",
    cust_num: "1001",
    cust_nm: "Shared Co",
    shipto: "00000002",
    balance: 10,
    overdue: true,
  },
  {
    tenant: "bf",
    invoice: "BF-3",
    cust_num: "1001",
    cust_nm: "Shared Co",
    shipto: "00000001",
    balance: 5,
    overdue: false,
  },
  {
    tenant: "cpg",
    invoice: "CPG-1",
    cust_num: "1001",
    cust_nm: "Shared Co CPG",
    shipto: "00000001",
    balance: 80,
    overdue: true,
  },
  {
    tenant: "bf",
    invoice: "BF-4",
    cust_num: "2002",
    cust_nm: null,
    shipto: "SHIPTO99",
    balance: 25,
    overdue: true,
  },
];

function kpiTotals(rows: OpenInvoice[]) {
  let invoices = 0;
  let balance = 0;
  let overdueInvoices = 0;
  let overdueAmt = 0;
  for (let i = 0; i < rows.length; i++) {
    invoices += 1;
    balance += rows[i].balance;
    if (rows[i].overdue) {
      overdueInvoices += 1;
      overdueAmt += rows[i].balance;
    }
  }
  return { invoices: invoices, balance: balance, overdueInvoices: overdueInvoices, overdueAmt: overdueAmt };
}

function overdueBars(rows: OpenInvoice[]): OverdueBar[] {
  const grouped: Record<string, OverdueBar> = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.overdue) continue;
    const key = row.tenant + "|" + row.cust_num;
    const name = (row.cust_nm && row.cust_nm.trim()) || row.cust_num;
    if (!grouped[key]) {
      grouped[key] = { tenant: row.tenant, cust: row.cust_num, name: name, count: 0, total: 0 };
    }
    grouped[key].count += 1;
    grouped[key].total += row.balance;
  }
  return Object.keys(grouped)
    .map(function (key) {
      return grouped[key];
    })
    .sort(function (a, b) {
      return b.total - a.total;
    });
}

function drilldownMatches(row: OpenInvoice, customer: string, tenant?: string) {
  if (tenant && row.tenant !== tenant) return false;
  const needle = customer.toLowerCase();
  const custNum = (row.cust_num || "").toLowerCase();
  const headerName = ((row.cust_nm && row.cust_nm.trim()) || row.shipto || row.cust_num || "Unknown").toLowerCase();
  return custNum === needle || headerName === needle;
}

function drilldownForBar(rows: OpenInvoice[], bar: OverdueBar, combined: boolean) {
  const customer = String(bar.cust || "").trim();
  const query = withRowTenant(
    { dash: "ar-open", metric: "arOverdueAmt", overdue: "1", customer: customer },
    combined ? { tenant: bar.tenant } : {}
  );
  const tenant = combined ? String(query.tenant || "") : "";
  const matched: OpenInvoice[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.overdue) continue;
    if (drilldownMatches(row, customer, tenant || undefined)) matched.push(row);
  }
  let total = 0;
  for (let i = 0; i < matched.length; i++) total += matched[i].balance;
  return { query: query, count: matched.length, total: total, rows: matched };
}

function scopeRows(rows: OpenInvoice[], tenant?: string) {
  if (!tenant) return rows.slice();
  return rows.filter(function (row) {
    return row.tenant === tenant;
  });
}

test("overdue bars group by tenant + cust_num and never label by shipto", function () {
  const bars = overdueBars(INVOICES);
  assert.equal(bars.length, 3);
  const labels = bars.map(function (bar) {
    return bar.name;
  });
  const shiptos = INVOICES.map(function (row) {
    return row.shipto;
  });
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i];
    const isShiptoOnly = shiptos.indexOf(label) >= 0 && bars[i].cust !== label;
    assert.equal(isShiptoOnly, false, "label leaked shipto: " + label);
  }
  const unnamed = bars.find(function (bar) {
    return bar.cust === "2002";
  });
  assert.ok(unnamed);
  assert.equal(unnamed!.name, "2002");
  assert.notEqual(unnamed!.name, "SHIPTO99");
  const bf = bars.find(function (bar) {
    return bar.tenant === "bf" && bar.cust === "1001";
  });
  assert.ok(bf);
  assert.equal(bf!.name, "Shared Co");
  assert.equal(bf!.count, 2);
  assert.equal(bf!.total, 50);
});

test("each overdue bar round-trips to a drilldown with the same count and amount", function () {
  const modes: Array<{ combined: boolean; tenant?: string }> = [
    { combined: false, tenant: "bf" },
    { combined: false, tenant: "cpg" },
    { combined: true },
  ];
  for (let m = 0; m < modes.length; m++) {
    const mode = modes[m];
    const rows = scopeRows(INVOICES, mode.tenant);
    const kpis = kpiTotals(rows);
    const bars = overdueBars(rows);
    let barOverdueCount = 0;
    let barOverdueAmt = 0;
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      const drilled = drilldownForBar(rows, bar, mode.combined);
      assert.equal(drilled.query.customer, bar.cust);
      if (mode.combined) {
        assert.equal(drilled.query.tenant, bar.tenant);
        assert.match(combinedCustomerChartLabel({ tenant: bar.tenant, cust: bar.cust, name: bar.name }), /^(CPG|BF) · /);
      } else {
        assert.equal(drilled.query.tenant, undefined);
      }
      assert.equal(drilled.count, bar.count, mode.tenant || "combined" + " " + bar.cust);
      assert.equal(drilled.total, bar.total, mode.tenant || "combined" + " " + bar.cust);
      assert.ok(drilled.count > 0, "empty drilldown for " + bar.cust);
      barOverdueCount += bar.count;
      barOverdueAmt += bar.total;
    }
    assert.equal(barOverdueCount, kpis.overdueInvoices);
    assert.equal(barOverdueAmt, kpis.overdueAmt);
  }
});

test("KPI invoice / overdue totals are independent of overdue bar grouping", function () {
  const before = kpiTotals(INVOICES);
  const bars = overdueBars(INVOICES);
  const after = kpiTotals(INVOICES);
  assert.deepEqual(after, before);
  assert.equal(before.invoices, 5);
  assert.equal(before.overdueInvoices, 4);
  assert.equal(before.overdueAmt, 155);
  assert.equal(before.balance, 160);
  let barAmt = 0;
  for (let i = 0; i < bars.length; i++) barAmt += bars[i].total;
  assert.equal(barAmt, before.overdueAmt);
});

test("shipto is never the overdue bar key or drill customer", function () {
  const bars = overdueBars(INVOICES);
  for (let i = 0; i < bars.length; i++) {
    assert.notEqual(bars[i].cust, "00000001");
    assert.notEqual(bars[i].cust, "SHIPTO99");
    assert.notEqual(bars[i].name, "00000001");
    assert.notEqual(bars[i].name, "SHIPTO99");
    const drilled = drilldownForBar(INVOICES, bars[i], true);
    assert.notEqual(drilled.query.customer, "00000001");
    assert.notEqual(drilled.query.customer, "SHIPTO99");
  }
});

test("AR Open SQL groups overdue bars by AR cust_num and looks up names after grouping", function () {
  const src = readFileSync("app/api/ar/open/route.ts", "utf8");
  const page = readFileSync("app/ar-ap-dash/open/page.tsx", "utf8");
  const drill = readFileSync("app/lib/loadArDrilldown.ts", "utf8");
  assert.match(src, /h\.invoice_num = NULLIF\(TRIM\(ar\.invoice_num\), ''\)/);
  assert.doesNotMatch(src, /NULLIF\(TRIM\(h\.invoice_num\), ''\) = NULLIF\(TRIM\(ar\.invoice_num\), ''\)/);
  assert.match(drill, /NULLIF\(TRIM\(h\.invoice_num\), ''\) = NULLIF\(TRIM\(ar\.invoice_num\), ''\)/);
  assert.match(src, /h\.tenant_id = c\.tenant_tag/);
  assert.match(src, /ORDER BY h\.inv_date DESC, h\.invoice_num DESC/);
  assert.match(src, /joinHeader = shouldJoinInvoiceHForAr\(salesman\) \|\| sm\.needed/);
  assert.match(src, /LEFT JOIN public\.nte_invoice_h h ON \(\$\{joinHeader\}::boolean\)/);
  assert.match(src, /COALESCE\(NULLIF\(TRIM\(ar\.cust_num\), ''\), 'Unknown'\) as cust_num/);
  assert.match(src, /LEFT JOIN LATERAL \(/);
  assert.match(src, /h\.cust_num = o\.cust_num/);
  assert.match(src, /NULLIF\(TRIM\(h\.cust_nm\), ''\) as cust_nm/);
  assert.match(src, /GROUP BY tenant_tag, cust_num/);
  assert.doesNotMatch(src, /GROUP BY tenant_tag, customer/);
  const overdueSelect = src.slice(src.indexOf("'overdue_cust'"), src.indexOf("GROUP BY tenant_tag, cust_num"));
  assert.equal(overdueSelect.indexOf("shipto"), -1);
  assert.match(src, /unnest\(\$\{sm\.tags\}/);
  assert.match(src, /\$\{salesman\}::text IS NULL OR \(LOWER\(NULLIF\(TRIM\(h\.slsman\)/);
  assert.match(page, /String\(row\?\.cust \|\| ""\)\.trim\(\)/);
  assert.match(page, /withRowTenant\(\{ dash: "ar-open", metric: "arOverdueAmt", overdue: "1", customer \}, row\)/);
  assert.match(page, /combinedCustomerChartLabel/);
  assert.match(page, /cust: row\.cust/);
  assert.doesNotMatch(src, /LIMIT 5000/);
  assert.doesNotMatch(src, /LIMIT 400/);
  assert.doesNotMatch(src, /ORDER BY label\s+LIMIT/);
  assert.match(page, /selectedCustomerName/);
});

test("collapseArOpenCatalog keeps in-scope names and never leaks the other tenant", function () {
  const one = collapseArOpenCatalog([{ tenant_tag: "bf", label: "SHARED1", name: "BF Visible Co" }]);
  assert.deepEqual(one.customers, ["SHARED1"]);
  assert.equal(one.names.SHARED1, "BF Visible Co");
  const both = collapseArOpenCatalog([
    { tenant_tag: "cpg", label: "SHARED1", name: "CPG Co" },
    { tenant_tag: "bf", label: "SHARED1", name: "BF Co" },
  ]);
  assert.deepEqual(both.customers, ["SHARED1"]);
  assert.equal(both.names.SHARED1, "CPG · CPG Co / BF · BF Co");
  const overlay = applyDemoOverlay({
    selectedCustomer: "SHARED1",
    selectedCustomerName: both.names.SHARED1,
  });
  assert.notEqual(overlay.selectedCustomerName, "CPG Co");
  assert.notEqual(overlay.selectedCustomerName, "BF Co");
  assert.notEqual(overlay.selectedCustomerName, both.names.SHARED1);
});

test("Demo overlay keeps overdue dollars and cust_num; names stay disguised", function () {
  const bars = overdueBars(INVOICES).map(function (bar) {
    return {
      name: bar.name,
      cust: bar.cust,
      total: bar.total,
      count: bar.count,
      tenant: bar.tenant,
      pct: 40,
    };
  });
  const payload = applyDemoOverlay({
    kpis: { invoices: 5, balance: 160, overdueInvoices: 4, overdueAmt: 155 },
    overdue: bars,
    customers: ["1001", "2002"],
  });
  assert.equal(payload.kpis.overdueAmt, 155);
  assert.equal(payload.kpis.balance, 160);
  assert.equal(payload.overdue[0].cust, bars[0].cust);
  assert.equal(payload.overdue[0].total, bars[0].total);
  assert.equal(payload.overdue[0].count, bars[0].count);
  assert.equal(payload.overdue[0].tenant, bars[0].tenant);
  assert.equal(payload.overdue[0].name, overlayCustomerName(bars[0].cust));
  assert.notEqual(payload.overdue[0].name, "Shared Co");
  assert.notEqual(payload.overdue[0].name, "SHIPTO99");
});

test("combined overdue labels keep the CPG · / BF · prefix", function () {
  const cpg = clipCombinedLabel(
    combinedCustomerChartLabel({ tenant: "cpg", cust: "1001", name: "Shared Co CPG" }),
    22
  );
  const bf = clipCombinedLabel(
    combinedCustomerChartLabel({ tenant: "bf", cust: "2002", name: "2002" }),
    22
  );
  assert.match(cpg, /^CPG · /);
  assert.match(bf, /^BF · /);
  assert.equal(combinedCustomerChartLabel({ cust: "1001", name: "Shared Co" }), "Shared Co");
});
