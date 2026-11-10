import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formatValue } from "./format";
import { exportPageCountLabel, layoutReport } from "./layout";
import { buildTemplateDoc } from "./templates";
import type { ReportDoc, ReportFilters, ResolvedMap } from "./types";

const FILTERS: ReportFilters = {
  year: "all",
  month: "all",
  salesman: "all",
  branch: "all",
  productLine: "all",
  priceGroup: "all",
};

/** CPG YTD / AR from read-only nte_invoice_h + nte_accounting_open_ar (2026-01-01..2026-11-10). */
const CPG_YTD = 14465231.86;
const CPG_YTD_GP = 3126760.63;
const CPG_AR = 2298262.57;
const CPG_AR_OVERDUE = 978269.58;

const LIVE_EXCEPTIONS = [
  {
    title: "Overdue AR",
    detail:
      "$978K overdue · 43% of open AR $2.30M — Cash sitting in past-due invoices is the fastest lever on working capital this morning.",
  },
  {
    title: "Inventory shorts",
    detail: "$180K short · 40 at-risk SKUs — Short A-items starve fill rate and push orders onto backorder.",
  },
  {
    title: "Fill rate",
    detail: "84.2% of qty ordered this period — Missed fills become backorders and lost next-day revenue.",
  },
  {
    title: "Backorders",
    detail: "11.0% of qty ordered on backorder — Open backorders are promises already missed — clear them or reset the customer.",
  },
  {
    title: "Aged open orders",
    detail: "12 orders 91+ days · $88K of 40 open ($610K) — Stale open orders tie up inventory and hide service failures until the customer calls.",
  },
  {
    title: "Quotes expiring",
    detail: "18 open quotes · $240K expire in 14 days — Expiring quotes are near-term revenue that dies if nobody calls today.",
  },
  {
    title: "Late inbound POs",
    detail:
      "9 late of 40 open ($610K) — Past promise means the promise date is already late. A blank promise date is only age. $0 open is not counted as stock still due.",
  },
  {
    title: "Sales grade C",
    detail: "C · 52.0/100 vs last year — The YTD scorecard is behind last year — mix, not a single invoice, is the issue.",
  },
];

const LIVE_MIKE_SAYS = [
  "Strained. Sales grade C (52.0/100). Biggest risk: $978K overdue · 43% of open AR $2.30M.",
  "",
  "Drivers",
  "• Overdue AR: $978K overdue · 43% of open AR $2.30M",
  "• Inventory shorts: $180K short · 40 at-risk SKUs",
  "• Fill rate: 84.2% of qty ordered this period",
  "",
  "Actions",
  "1) Work AR Open overdue invoices.",
  "2) Cover Inventory Shorts — A items first.",
  "3) Open Operations fill & rates.",
].join("\n");

function liveResolved(doc: ReportDoc): ResolvedMap {
  const resolved: ResolvedMap = {};
  const overview = {
    ytd: CPG_YTD,
    ytdGp: CPG_YTD_GP,
    ytdVsLytdPct: 0.107,
    ar: CPG_AR,
    arOverdue: CPG_AR_OVERDUE,
    workingCapital: 8900000,
    fillRate: 0.842,
    shortValue: 180000,
    financialsIncomplete: false,
    exceptions: LIVE_EXCEPTIONS,
    mikeSays: LIVE_MIKE_SAYS,
  };
  const scorecard = {
    grade: "C",
    score: 52,
    vsLabel: "LYTD",
    metrics: {
      sales: { current: CPG_YTD, yoyPct: 10.7 },
      gp: { current: CPG_YTD_GP, yoyPct: 4.2 },
      gpPct: { current: 21.6, yoyPct: -0.8 },
      customers: { current: 412, yoyPct: 2.1 },
    },
  };
  const pages = doc.pages;
  for (let p = 0; p < pages.length; p++) {
    const blocks = pages[p].blocks;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      if (block.tool === "get_executive_overview") resolved[block.id] = { ok: true, data: overview };
      else if (block.tool === "get_sales_scorecard") resolved[block.id] = { ok: true, data: scorecard };
    }
  }
  return resolved;
}

function pageTexts(pages: ReturnType<typeof layoutReport>) {
  return pages.map(function (page) {
    const texts: string[] = [];
    for (let i = 0; i < page.items.length; i++) {
      const item = page.items[i];
      if (item.kind === "text") texts.push(item.text);
    }
    return texts;
  });
}

test("exportPageCountLabel is shown before PDF export", function () {
  assert.equal(exportPageCountLabel(1, "letter", "portrait"), "1 page · Letter portrait");
  assert.equal(exportPageCountLabel(2, "letter", "portrait"), "2 pages · Letter portrait");
  assert.equal(exportPageCountLabel(2), "2 pages");
  const studio = readFileSync("app/components/reports/ReportStudio.tsx", "utf8");
  const canvas = readFileSync("app/components/reports/ReportCanvas.tsx", "utf8");
  assert.match(studio, /data-testid="report-export-page-count"/);
  assert.match(studio, /Export PDF/);
  assert.ok(studio.indexOf("report-export-page-count") < studio.indexOf("Export PDF"));
  assert.match(canvas, /data-testid="report-preview-page-count"/);
});

test("executive one-pager Letter portrait keeps Needs Attention on one page with live-sized exceptions", function () {
  const doc = buildTemplateDoc("executive-one-pager");
  assert.ok(doc);
  assert.equal(doc && doc.pageSize, "letter");
  assert.equal(doc && doc.orientation, "portrait");
  assert.equal(doc && doc.templateId, "executive-one-pager");
  const pages = layoutReport(doc as ReportDoc, liveResolved(doc as ReportDoc), FILTERS);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].pageCount, 1);
  const texts = pageTexts(pages)[0];
  assert.equal(texts.filter(function (text) { return text === "NEEDS ATTENTION"; }).length, 1);
  for (let i = 0; i < LIVE_EXCEPTIONS.length; i++) {
    const title = LIVE_EXCEPTIONS[i].title;
    assert.equal(
      texts.some(function (text) {
        return text.indexOf(title) >= 0;
      }),
      true,
      "expected " + title + " on page 1"
    );
  }
  assert.ok(texts.indexOf(formatValue(CPG_YTD, "money")) >= 0);
  assert.ok(texts.indexOf(formatValue(CPG_YTD_GP, "money")) >= 0);
  assert.ok(texts.indexOf(formatValue(CPG_AR, "money")) >= 0);
  assert.equal(formatValue(CPG_YTD, "money"), "$14.47M");
  assert.equal(formatValue(CPG_YTD_GP, "money"), "$3.13M");
  assert.equal(formatValue(CPG_AR, "money"), "$2.30M");
});

test("the same live-sized starter overflows Letter portrait without the one-pager compact layout", function () {
  const doc = buildTemplateDoc("executive-one-pager");
  assert.ok(doc);
  const copy = Object.assign({}, doc, { templateId: "not-a-one-pager" });
  const pages = layoutReport(copy, liveResolved(copy), FILTERS);
  assert.ok(pages.length >= 2, "main-style density must still spill Needs Attention without compact");
  const texts = pageTexts(pages);
  const headingPage = texts.findIndex(function (page) {
    return page.indexOf("NEEDS ATTENTION") >= 0;
  });
  const latePage = texts.findIndex(function (page) {
    return page.some(function (text) {
      return text.indexOf("Late inbound POs") >= 0;
    });
  });
  assert.equal(headingPage, 0);
  assert.ok(latePage >= 1, "Needs Attention rows split after the heading on the uncompacted starter");
});
