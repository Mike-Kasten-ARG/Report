import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { WHY_DOWN_CHIP_LABEL, WHY_DOWN_QUESTION } from "./bi/whyDown";
import {
  BRIEF_CARD_DRILL_DOCS,
  briefCardDrill,
  briefHealthFollowUps,
  briefWhyDownContext,
  exceptionFamily,
  moneyLabel,
  pickBrief360,
  salesInvoiceHref,
  scopedNoun,
} from "./briefCardDrill";
import { mikes360Href, singleProductLine } from "./mikes360/href";

const LEE = {
  year: 2026,
  month: 9,
  salesman: "Lee",
  branch: "East",
};

test("sales cards open Invoice Overview with sidebar filters, or drilldown when a customer/SKU is set", function () {
  assert.equal(salesInvoiceHref(LEE), "/invoice-dash/overview?year=2026&month=9&salesman=Lee&branch=East");
  assert.equal(
    salesInvoiceHref(Object.assign({}, LEE, { customer: "1001" })),
    "/invoice-dash/drilldown?year=2026&month=9&salesman=Lee&branch=East&metric=invoices&cust=1001"
  );
  assert.equal(
    salesInvoiceHref({ product: "WIRE-1", year: 2026 }),
    "/invoice-dash/drilldown?year=2026&metric=lines&product=WIRE-1"
  );
});

test("360 deep links pre-fill the existing Mike's 360 query params plus chrome filters", function () {
  assert.equal(mikes360Href("customer", "1001", LEE), "/mikes-360/customer?year=2026&month=9&salesman=Lee&branch=East&customer=1001");
  assert.equal(mikes360Href("salesman", "Lee", LEE), "/mikes-360/salesman?year=2026&month=9&branch=East&salesman=Lee");
  assert.equal(mikes360Href("vendor", "ACME", LEE), "/mikes-360/vendor?year=2026&month=9&salesman=Lee&branch=East&vendor=ACME");
  assert.equal(mikes360Href("product", "WIRE-1", LEE), "/mikes-360/product?year=2026&month=9&salesman=Lee&branch=East&product=WIRE-1");
  assert.equal(
    mikes360Href("product-line", "PIPE", LEE),
    "/mikes-360/product-line?year=2026&month=9&salesman=Lee&branch=East&productLine=PIPE"
  );
  assert.equal(singleProductLine("PIPE,VALVE"), "");
  assert.equal(mikes360Href("product-line", "PIPE,VALVE", LEE).indexOf("productLine=") < 0, true);
});

test("pickBrief360 prefers the most specific entity for the card family and skips empty filters", function () {
  assert.equal(pickBrief360({}, "sales"), null);
  assert.equal(pickBrief360(LEE, "sales")!.kind, "salesman");
  assert.equal(pickBrief360(Object.assign({}, LEE, { customer: "1001" }), "sales")!.kind, "customer");
  assert.equal(pickBrief360({ vendor: "ACME", salesman: "Lee" }, "ap")!.kind, "vendor");
  assert.equal(pickBrief360({ salesman: "Lee" }, "ap"), null);
  assert.equal(pickBrief360({ product: "WIRE-1", productLine: "PIPE" }, "inventory")!.kind, "product");
  assert.equal(pickBrief360({ productLine: "PIPE,VALVE" }, "sales"), null);
});

test("week and YTD why questions stay on Morning Brief tools and include the live dollar amounts", function () {
  const week = briefCardDrill("this-week", LEE, { thisWeek: 48000, lastWeek: 52000, lastWeekToDate: 41000 });
  assert.equal(week.dashHref.indexOf("/invoice-dash/overview") === 0, true);
  assert.equal(week.mike360!.label, "Salesman 360");
  assert.match(week.whyQuestion, /this week's invoice sales for salesman Lee, branch East/);
  assert.match(week.whyQuestion, /\$48K versus LWTD \$41K/);
  assert.equal(week.whyQuestion.indexOf("versus last week $52K") < 0, true);
  assert.equal(week.whyLabel, "Ask why");
  assert.equal(week.predict, false);

  const ytd = briefCardDrill("ytd", { customer: "1001" }, { ytd: 2100000, lytd: 1900000 });
  assert.equal(ytd.dashHref.indexOf("/invoice-dash/drilldown") === 0, true);
  assert.equal(ytd.mike360!.kind, "customer");
  assert.match(ytd.whyQuestion, /YTD invoice sales for customer 1001/);
  assert.match(ytd.whyQuestion, /\$2\.10M versus LYTD \$1\.90M/);
  assert.equal(ytd.whyDownContext, null);

  const mtdDown = briefCardDrill("mtd", LEE, { mtd: 80000, lmtd: 100000 });
  assert.equal(mtdDown.whyLabel, WHY_DOWN_CHIP_LABEL);
  assert.equal(mtdDown.whyQuestion, WHY_DOWN_QUESTION);
  assert.ok(mtdDown.whyDownContext);
  assert.equal(mtdDown.whyDownContext!.compare, "mom");
  assert.equal(mtdDown.whyDownContext!.current, 80000);
  assert.equal(briefWhyDownContext("this-week", LEE, { thisWeek: 1, lastWeek: 2 }), null);

  const gradeDown = briefCardDrill("mike-says", LEE, { momDelta: -1.1, monthScore: 62.1, priorMonthScore: 63.2 });
  assert.equal(gradeDown.whyLabel, WHY_DOWN_CHIP_LABEL);
  assert.ok(gradeDown.whyDownContext);
  assert.equal(gradeDown.whyDownContext!.metric, "sales_grade");
  assert.equal(gradeDown.whyDownContext!.delta, -1.1);
  assert.equal(briefWhyDownContext("mike-says", LEE, { momDelta: null }), null);
});

test("exceptions keep their dash href and add a scoped Ask why plus 360 when possible", function () {
  assert.equal(exceptionFamily("ar-overdue"), "ar");
  assert.equal(exceptionFamily("purchasing-late"), "purchasing");
  const row = briefCardDrill(
    "exception",
    { customer: "1001", salesman: "Lee" },
    {
      exception: {
        id: "ar-overdue",
        title: "Overdue AR",
        metric: "$120K overdue · 22% of open AR",
        why: "Cash sitting in past-due invoices is the fastest lever on working capital this morning.",
        href: "/ar-ap-dash/open?overdue=1&salesman=Lee",
      },
    }
  );
  assert.equal(row.dashHref, "/ar-ap-dash/open?overdue=1&salesman=Lee");
  assert.equal(row.family, "ar");
  assert.equal(row.mike360!.kind, "customer");
  assert.match(row.whyQuestion, /Overdue AR/);
  assert.match(row.whyQuestion, /customer 1001/);
  assert.equal(row.whyQuestion.indexOf("Hermes") < 0, true);
});

test("forecasts open Ask Mike in Predict mode", function () {
  const row = briefCardDrill("prediction", LEE, {
    prediction: {
      forecast: "SKU WIRE-1 likely to stock out in 9 days",
      href: "/inventory-dash/shorts?salesman=Lee",
      action: "Cover shorts",
    },
  });
  assert.equal(row.predict, true);
  assert.equal(row.dashHref, "/inventory-dash/shorts?salesman=Lee");
  assert.match(row.whyQuestion, /WIRE-1/);
});

test("Mike Says follow-ups include health, week, YTD, and the matching 360", function () {
  const chips = briefHealthFollowUps(LEE, { health: "Mixed", thisWeek: 10, lastWeek: 12, ytd: 100, lytd: 90 });
  const labels = chips.map(function (row) {
    return row.label;
  });
  assert.deepEqual(labels, ["Why this health", "Why this week", "Why YTD", "Salesman 360"]);
  assert.match(chips[0].question, /Mixed this morning/);
  assert.equal(scopedNoun("this week's invoice sales", LEE), "this week's invoice sales for salesman Lee, branch East");
  assert.equal(moneyLabel(500), "$500");
  assert.equal(moneyLabel(48000), "$48K");
});

test("docs table covers sales, exceptions, position, and forecasts without Hermes naming", function () {
  const blob = BRIEF_CARD_DRILL_DOCS.map(function (row) {
    return row.card + " " + row.dash + " " + row.mike360 + " " + row.askWhy;
  }).join("\n");
  assert.equal(BRIEF_CARD_DRILL_DOCS.length >= 12, true);
  assert.match(blob, /this week/);
  assert.match(blob, /Invoice Overview/);
  assert.match(blob, /Customer 360/);
  assert.match(blob, /Salesman 360/);
  assert.match(blob, /Ask why/);
  assert.doesNotMatch(blob, /Hermes/i);
});

test("Morning Brief page uses chrome-only drill and does not fetch extra endpoints for why/360", function () {
  const page = readFileSync(path.join(process.cwd(), "app/executive-overview/page.tsx"), "utf8");
  const chrome = readFileSync(path.join(process.cwd(), "app/components/BriefCardDrill.tsx"), "utf8");
  assert.match(page, /briefCardDrill/);
  assert.match(page, /BriefKpiDrill/);
  assert.match(chrome, /Ask why/);
  assert.doesNotMatch(page, /\/api\/mikes-360/);
  assert.doesNotMatch(page + chrome, /Hermes/i);
  const core = readFileSync(path.join(process.cwd(), "app/lib/executiveOverviewCore.ts"), "utf8");
  assert.equal(core.indexOf("briefCardDrill") < 0, true);
  assert.equal(core.indexOf("mikes360/href") < 0, true);
});
