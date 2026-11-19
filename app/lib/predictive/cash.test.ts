import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  COLLECTIONS_AGING_TODAY_SQL,
  collectionsAgingTodaySql,
  nyToday,
} from "../collections/aging";
import { applyDemoOverlay, overlayCustomerName } from "../demo/overlay";
import { applyPredictionsToBrief } from "./brief";
import { makePrediction } from "./format";
import {
  companyCollectionsFromPosition,
  customerCollectionsFromRows,
} from "./cash";
import type { OpenArPosition } from "../openArOverdue";

const READY: Extract<OpenArPosition, { ready: true }> = {
  ready: true,
  ar: 7900000,
  arOverdue: 5670000,
  arOverduePct: 0.717,
  overduePctPoints: 71.7,
  invoices: 5170,
  overdueInvoices: 4079,
  error: null,
};

test("large overdue share from the shared loader yields a company collections warning", function () {
  const warning = companyCollectionsFromPosition(READY, "/ar-ap-dash/open?overdue=1");
  assert.ok(warning);
  assert.equal(warning.type, "collections");
  assert.equal(warning.subject && warning.subject.kind, "ledger");
  assert.equal(warning.metrics && warning.metrics.overdue, 5670000);
  assert.match(warning.forecast, /past due/);
  assert.match(warning.forecast, /72%|71\.7%/);
  assert.equal(warning.insufficientData, false);
});

test("shared overdue still warns when customer acceleration rows are missing", function () {
  const company = companyCollectionsFromPosition(READY, "/ar-ap-dash/open?overdue=1");
  const customers = customerCollectionsFromRows([], function () {
    return "/ar-ap-dash/open";
  });
  assert.ok(company);
  assert.equal(customers.length, 0);
  const items = [company].concat(customers);
  assert.equal(items.length, 1);
  assert.equal(items[0].subject && items[0].subject.key, "open-ar");
});

test("predict path builds the company warning before the customer query and keeps it on failure", function () {
  const cash = readFileSync(join(process.cwd(), "app/lib/predictive/cash.ts"), "utf8");
  const run = readFileSync(join(process.cwd(), "app/lib/predictive/run.ts"), "utf8");
  const companyAt = cash.indexOf("companyCollectionsFromPosition(position, openHref)");
  const queryAt = cash.indexOf("const rows = await sql`");
  assert.ok(companyAt > 0 && queryAt > companyAt);
  assert.match(cash, /Company warning from the shared overdue source still stands/);
  assert.match(run, /loadOpenArPosition/);
  assert.match(run, /companyCollectionsFromPosition\(position, fallbackHref\)/);
});

test("Morning Brief margin forecast stamps account identity so existing overlay can hide M.R. ELECTRIC", function () {
  const realName = "M.R. ELECTRIC";
  const cust = "0002381";
  const disguised = overlayCustomerName(cust);
  const brief = applyPredictionsToBrief(
    {
      health: "Strained",
      headline: "Strained. Overdue AR is heavy.",
      drivers: ["Overdue AR $5.67M"],
      actions: [{ label: "Work AR Open", href: "/ar-ap-dash/open" }],
      text: "Strained.",
    },
    [
      makePrediction({
        type: "margin_erosion",
        typeLabel: "Margin-erosion accounts & SKUs",
        subjectKey: "cust:" + cust,
        title: "Forecast margin erosion · " + realName,
        forecast: realName + " is on track to keep giving back GP$ versus last year if the YTD drop continues.",
        confidencePct: 76,
        drivers: ["YTD GP$ $8,800"],
        action: "Open the Margin Report and price-review this account.",
        href: "/invoice-dash/margin?customer=" + cust,
        subject: { kind: "customer", key: cust, name: realName },
      }),
    ]
  );
  assert.equal(brief.nteCustomerId, cust);
  assert.equal(brief.accountName, realName);
  assert.ok(brief.drivers.some(function (row) {
    return row.indexOf(realName) >= 0;
  }));

  const payload = applyDemoOverlay({
    mikeBrief: brief,
    predictionGroups: [
      {
        type: "margin_erosion",
        items: [
          {
            title: "Forecast margin erosion · " + realName,
            forecast: "Prediction: " + realName + " is on track to keep giving back GP$.",
            subject: { kind: "customer", key: cust, name: realName },
          },
        ],
      },
    ],
    topCustomers: [{ cust: cust, name: realName, margin: 8800, sales: 12000 }],
  });
  const blob = JSON.stringify(payload);
  assert.equal(blob.indexOf(realName), -1);
  assert.equal(payload.topCustomers[0].name, disguised);
  assert.equal(payload.mikeBrief.accountName, disguised);
  assert.match(payload.mikeBrief.drivers.join(" "), new RegExp(disguised.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("unavailable is only for a missing shared overdue position", function () {
  assert.equal(
    companyCollectionsFromPosition(
      { ready: false, ar: null, arOverdue: null, arOverduePct: null, overduePctPoints: null, invoices: null, overdueInvoices: null, error: "timeout" },
      "/ar-ap-dash/open"
    ),
    null
  );
  assert.equal(
    companyCollectionsFromPosition(
      { ...READY, arOverdue: 0, arOverduePct: 0, overduePctPoints: 0 },
      "/ar-ap-dash/open"
    ),
    null
  );
});

test("predictive cash invoice age uses NY today, not UTC CURRENT_DATE", function () {
  const cash = readFileSync(join(process.cwd(), "app/lib/predictive/cash.ts"), "utf8");
  const nyAge = "GREATEST(0, " + COLLECTIONS_AGING_TODAY_SQL + " - inv_date)";
  assert.equal(cash.indexOf(nyAge) >= 0, true);
  assert.equal(cash.split(nyAge).length - 1, 3);
  assert.equal(cash.indexOf("CURRENT_DATE - inv_date") < 0, true);
  assert.equal(cash.indexOf("due_date < " + COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
});

test("PGlite 01:30 UTC: invoice age is the previous NY day, not UTC today", async function () {
  const asOf = new Date("2026-11-11T01:30:00.000Z");
  const nowExpr = "'2026-11-11 01:30:00+00'::timestamptz";
  const invDate = "2026-11-10";
  assert.equal(asOf.toISOString().slice(0, 10), "2026-11-11");
  assert.equal(nyToday(asOf), "2026-11-10");
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const ny = collectionsAgingTodaySql(nowExpr);
    const utc = "(" + nowExpr + " AT TIME ZONE 'UTC')::date";
    const result = await db.query<{ ny_age: number; utc_age: number }>(
      "SELECT GREATEST(0, " +
        ny +
        " - $1::date) as ny_age, GREATEST(0, " +
        utc +
        " - $1::date) as utc_age",
      [invDate]
    );
    const row = result.rows[0];
    assert.equal(Number(row.ny_age), 0);
    assert.equal(Number(row.utc_age), 1);
    const cash = readFileSync(join(process.cwd(), "app/lib/predictive/cash.ts"), "utf8");
    assert.equal(cash.indexOf("GREATEST(0, " + COLLECTIONS_AGING_TODAY_SQL + " - inv_date)") >= 0, true);
    assert.equal(cash.indexOf("GREATEST(0, CURRENT_DATE - inv_date)") < 0, true);
  } finally {
    await db.close();
  }
});
