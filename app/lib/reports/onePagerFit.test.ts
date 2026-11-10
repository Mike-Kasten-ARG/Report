import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formatValue } from "./format";
import { exportPageCountLabel, layoutReport, PAPER_THEME } from "./layout";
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

const LONG_NAME =
  "Piedmont Electrical & Lighting Supply of North Charleston / customer 44821-A";
const LONG_DETAIL =
  "Open quote 44821-A for 14-day follow-up on the North Charleston counter book — mix, not a single invoice, is the issue, and the warehouse still owes A-item coverage before Friday’s truck.";

function longNamedExceptions() {
  return LIVE_EXCEPTIONS.map(function (row) {
    return {
      title: row.title + " — " + LONG_NAME,
      detail: row.detail + " " + LONG_DETAIL,
    };
  });
}

function extraExceptions() {
  return [
    { title: "Extra row 9", detail: "Ninth exception — " + LONG_DETAIL },
    { title: "Extra row 10", detail: "Tenth exception — " + LONG_DETAIL },
    { title: "Extra row 11", detail: "Eleventh exception — " + LONG_DETAIL },
    { title: "Extra row 12", detail: "Twelfth exception — " + LONG_DETAIL },
  ];
}

function withTableLimit(doc: ReportDoc, limit: number): ReportDoc {
  const copy = JSON.parse(JSON.stringify(doc)) as ReportDoc;
  for (let p = 0; p < copy.pages.length; p++) {
    const blocks = copy.pages[p].blocks;
    for (let i = 0; i < blocks.length; i++) {
      const table = blocks[i].bind && blocks[i].bind.table;
      if (table) table.limit = limit;
    }
  }
  return copy;
}

function liveResolved(doc: ReportDoc, exceptions?: { title: string; detail: string }[]): ResolvedMap {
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
    exceptions: exceptions || LIVE_EXCEPTIONS,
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

function allTexts(pages: ReturnType<typeof layoutReport>) {
  const out: string[] = [];
  const per = pageTexts(pages);
  for (let p = 0; p < per.length; p++) {
    for (let i = 0; i < per[p].length; i++) out.push(per[p][i]);
  }
  return out;
}

function assertTitlesKept(pages: ReturnType<typeof layoutReport>, titles: string[]) {
  const texts = allTexts(pages);
  for (let i = 0; i < titles.length; i++) {
    const title = titles[i];
    assert.equal(
      texts.some(function (text) {
        return text.indexOf(title) >= 0;
      }),
      true,
      "silently dropped " + title + " while label is " + exportPageCountLabel(pages[0] && pages[0].pageCount, "letter", "portrait")
    );
  }
}

test("long exception names still appear; overflow paginates instead of clipping", function () {
  const doc = buildTemplateDoc("executive-one-pager");
  assert.ok(doc);
  const rows = longNamedExceptions();
  const pages = layoutReport(doc as ReportDoc, liveResolved(doc as ReportDoc, rows), FILTERS);
  const label = exportPageCountLabel(pages[0].pageCount || pages.length, "letter", "portrait");
  assertTitlesKept(pages, ["Quotes expiring", "Late inbound POs", "Sales grade C"]);
  assert.ok(pages.length >= 2, "long names must paginate instead of clipping while still saying 1 page");
  assert.equal(label, pages.length + " pages · Letter portrait");
  assert.equal(pages[0].pageCount, pages.length);
});

test("more than 8 Needs Attention rows are not silently dropped", function () {
  const base = buildTemplateDoc("executive-one-pager");
  assert.ok(base);
  const doc = withTableLimit(base as ReportDoc, 12);
  const rows = LIVE_EXCEPTIONS.concat(extraExceptions());
  const pages = layoutReport(doc, liveResolved(doc, rows), FILTERS);
  const titles = rows.map(function (row) {
    return row.title;
  });
  assertTitlesKept(pages, titles);
  const label = exportPageCountLabel(pages[0].pageCount || pages.length, "letter", "portrait");
  assert.ok(pages.length >= 2, "12 rows must paginate rather than drop extras on a fake 1 page");
  assert.equal(label, pages.length + " pages · Letter portrait");
  assert.equal(pages[0].pageCount, pages.length);
});

test("executive one-pager table body stays at least 8pt", function () {
  const doc = buildTemplateDoc("executive-one-pager");
  assert.ok(doc);
  const pages = layoutReport(doc as ReportDoc, liveResolved(doc as ReportDoc, longNamedExceptions()), FILTERS);
  const tooSmall: number[] = [];
  for (let p = 0; p < pages.length; p++) {
    const items = pages[p].items;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind !== "text") continue;
      if (item.color !== PAPER_THEME.ink) continue;
      if (item.size < 8) tooSmall.push(item.size);
    }
  }
  assert.equal(tooSmall.length, 0, "ink body below 8pt: " + tooSmall.slice(0, 8).join(","));
  const layout = readFileSync("app/lib/reports/layout.ts", "utf8");
  assert.doesNotMatch(layout, /bodySize = cur\.compact \? 7/);
  assert.match(layout, /const bodySize = 8/);
});
