import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { suggestAskTools } from "../askEval";
import { overlaySalesmanName } from "../demo/overlay";
import {
  applyScorecardWhyDownHouse,
  assembleWhyDownPayload,
  displayWhyDownPrompt,
  downWhyDownDrivers,
  formatWhyDownNarrative,
  isWhyDownQuestion,
  overlayWhyDownAskPayload,
  overlayWhyDownContextForDisplay,
  parseWhyDownCompare,
  rankWhyDownDrivers,
  sanitizeWhyDownContext,
  shapeWhyDownDriver,
  WHY_DOWN_CHIP_LABEL,
  WHY_DOWN_QUESTION,
  whyDownContextFromFilters,
  whyDownIsDown,
  whyDownLoadInputFromContext,
} from "./whyDown";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("why-down router locks the chip question and sales-grade slip", function () {
  assert.equal(isWhyDownQuestion(WHY_DOWN_QUESTION), true);
  assert.equal(isWhyDownQuestion(WHY_DOWN_CHIP_LABEL), true);
  assert.equal(isWhyDownQuestion("Why is this down?"), true);
  assert.equal(isWhyDownQuestion("Why is MTD invoice sales down versus LMTD?"), true);
  assert.equal(isWhyDownQuestion("Why is the sales grade slipping?"), true);
  assert.equal(isWhyDownQuestion("How healthy is the company this morning?"), false);
  assert.equal(isWhyDownQuestion("What is YTD GP% on invoices?"), false);
  assert.equal(displayWhyDownPrompt(WHY_DOWN_QUESTION), WHY_DOWN_CHIP_LABEL);
  assert.deepEqual(suggestAskTools(WHY_DOWN_QUESTION), ["get_kpi_why_down"]);
  assert.deepEqual(suggestAskTools("Why is this down?"), ["get_kpi_why_down"]);
  assert.deepEqual(suggestAskTools("Why is the sales grade slipping?"), ["get_kpi_why_down"]);
});

test("sanitize context keeps compare, amounts, and entity filters", function () {
  const ctx = sanitizeWhyDownContext({
    kind: "bi-why-down",
    surface: "invoice-variance",
    metric: "invoice_sales",
    compare: "yoy",
    label: "Acme MoM",
    current: 80,
    prior: 100,
    pct: -20,
    delta: -20,
    entityKind: "customer",
    entityId: "1001",
    entityName: "Acme",
    year: "2026",
    month: "9",
    salesman: "Lee",
    customer: "1001",
  });
  assert.ok(ctx);
  assert.equal(ctx.compare, "yoy");
  assert.equal(ctx.entityKind, "customer");
  assert.equal(ctx.entityId, "1001");
  assert.equal(ctx.current, 80);
  assert.equal(sanitizeWhyDownContext({ surface: "brief" }), null);
  assert.equal(parseWhyDownCompare("YoY"), "yoy");
  assert.equal(parseWhyDownCompare(""), "mom");
  assert.equal(whyDownIsDown({ delta: -4.2 }), true);
  assert.equal(whyDownIsDown({ current: 80, prior: 100 }), true);
  assert.equal(whyDownIsDown({ current: 120, prior: 100 }), false);
});

test("driver assembly ranks downs first and fail-softs when sparse", function () {
  const acme = shapeWhyDownDriver({
    kind: "customer",
    id: "1001",
    name: "Acme Supply",
    current: 80,
    prior: 100,
  });
  const beta = shapeWhyDownDriver({
    kind: "customer",
    id: "2002",
    name: "Beta Co",
    current: 10,
    prior: 80,
  });
  const up = shapeWhyDownDriver({
    kind: "customer",
    id: "3003",
    name: "Up Co",
    current: 120,
    prior: 100,
  });
  assert.ok(acme && beta && up);
  assert.equal(acme.cust_num, "1001");
  assert.equal(acme.customerName, "Acme Supply");
  const ranked = rankWhyDownDrivers([up, acme, beta]);
  assert.deepEqual(
    ranked.map(function (row) {
      return row.id;
    }),
    ["2002", "1001", "3003"]
  );
  const downs = downWhyDownDrivers([up, acme, beta]);
  assert.deepEqual(
    downs.map(function (row) {
      return row.id;
    }),
    ["2002", "1001"]
  );

  const sparse = assembleWhyDownPayload({
    compare: "mom",
    label: "Invoice sales MoM",
    house: null,
    customers: [],
    lines: [],
    invoices: [],
    missing: ["product lines"],
  });
  assert.equal(sparse.sparse, true);
  assert.match(sparse.summary, /sparse/i);
  assert.match(sparse.summary, /Invoice Variance/);
  assert.match(sparse.summary, /Unavailable: product lines/);

  const line = shapeWhyDownDriver({
    kind: "line",
    id: "PIPE",
    name: "PIPE",
    current: 20,
    prior: 50,
  });
  const invoice = shapeWhyDownDriver({
    kind: "invoice",
    id: "INV-9",
    name: "Acme Supply",
    cust: "1001",
    current: 0,
    prior: 40,
    invDate: "2026-08-04",
  });
  const packed = assembleWhyDownPayload({
    compare: "mom",
    label: "Invoice sales MoM",
    house: {
      current: 80,
      prior: 100,
      delta: -20,
      pct: -20,
      invoices: 4,
      priorInvoices: 6,
      down: true,
    },
    customers: [acme],
    lines: [line!],
    invoices: [invoice!],
  });
  assert.equal(packed.sparse, false);
  assert.match(packed.summary, /down/);
  assert.match(packed.summary, /Acme Supply/);
  assert.match(packed.summary, /PIPE/);
  assert.match(packed.summary, /INV-9|Acme Supply/);
  assert.match(formatWhyDownNarrative(packed), /Invoice count 4 vs 6/);
});

test("load input prefers chip entity over sidebar all", function () {
  const input = whyDownLoadInputFromContext("yb", {
    year: "2026",
    month: "9",
    salesman: "all",
    customer: "",
    whyDownContext: whyDownContextFromFilters(
      "invoice-variance",
      "invoice_sales",
      "mom",
      { year: "2026", month: "9" },
      { entityKind: "customer", entityId: "1001", entityName: "Acme" }
    ),
  });
  assert.equal(input.customer, "1001");
  assert.equal(input.compare, "mom");
  assert.equal(input.year, 2026);
  assert.equal(input.month, 9);
});

test("scorecard why targets pts delta, not invoice $ up", function () {
  const packed = assembleWhyDownPayload({
    compare: "mom",
    metric: "scorecard",
    label: "Sales score",
    house: {
      current: 1014000,
      prior: 1000000,
      delta: 14000,
      pct: 1.4,
      invoices: 40,
      priorInvoices: 38,
      down: false,
    },
    customers: [],
    lines: [],
    invoices: [],
  });
  assert.match(packed.summary, /up/);
  const scored = applyScorecardWhyDownHouse(
    packed,
    { score: 62.1, mom: { delta: -1.1, priorScore: 63.2, priorLabel: "Aug" } },
    { kind: "bi-why-down", surface: "scorecard", metric: "scorecard", compare: "mom", label: "Sales score", delta: -1.1 }
  );
  assert.equal(scored.unit, "pts");
  assert.equal(scored.house && scored.house.down, true);
  assert.equal(scored.house && scored.house.delta, -1.1);
  assert.match(scored.summary, /62\.1 pts/);
  assert.match(scored.summary, /down 1\.1 pts/);
  assert.doesNotMatch(scored.summary, /is down 62\.1 pts/);
  assert.doesNotMatch(scored.summary, /decreased by 62\.1/);
  assert.match(scored.summary, /mix versus last year, not house dollars/);
  assert.doesNotMatch(scored.summary, /is up \$/);
  assert.doesNotMatch(scored.summary, /example\.com/);
  assert.doesNotMatch(scored.summary, /your-dashboard-url/);
});

test("Demo Why-down ask payload and context hide Inform salesman codes", function () {
  const packed = assembleWhyDownPayload({
    compare: "mom",
    label: "NATHAN WEISS invoice sales",
    salesmen: [
      shapeWhyDownDriver({
        kind: "salesman",
        id: "NATHAN WEISS",
        name: "NATHAN WEISS",
        salesman: "NATHAN WEISS",
        current: 90,
        prior: 28000,
      })!,
    ],
    house: {
      current: 90,
      prior: 28000,
      delta: -27910,
      pct: -99.7,
      invoices: 1,
      priorInvoices: 26,
      down: true,
    },
  });
  const shown = overlayWhyDownAskPayload(packed);
  const demo = overlaySalesmanName("NATHAN WEISS");
  assert.equal(shown.salesmen[0].id, demo);
  assert.equal(shown.salesmen[0].name, demo);
  assert.equal(shown.summary.indexOf("NATHAN WEISS"), -1);
  const ctx = overlayWhyDownContextForDisplay(
    whyDownContextFromFilters(
      "invoice-variance",
      "invoice_sales",
      "mom",
      { salesman: "NATHAN WEISS" },
      { entityKind: "salesman", entityId: "NATHAN WEISS", entityName: "NATHAN WEISS" }
    )
  );
  assert.ok(ctx);
  assert.equal(ctx.salesman, demo);
  assert.equal(ctx.entityId, demo);
  assert.equal(ctx.entityName, demo);
});

test("why-down wiring stays on Invoice Dash variance SQL and Ask Mike chips", function () {
  const load = read("app/lib/bi/whyDownLoad.ts");
  const tools = read("app/lib/askTools.ts");
  const evalSrc = read("app/lib/askEval.ts");
  const page = read("app/invoice-dash/variance/page.tsx");
  const brief = read("app/executive-overview/page.tsx");
  const sales = read("app/executive-scorecards/sales/page.tsx");
  assert.equal(load.indexOf("ALTER TABLE"), -1);
  assert.equal(load.indexOf("ADD COLUMN"), -1);
  assert.equal(load.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(load.indexOf("FROM public.nte_invoice_d d") >= 0, true);
  assert.equal(load.indexOf("REPLACE(REPLACE(TRIM(h.mdse_amt)") >= 0, true);
  assert.equal(load.indexOf('TRIM(d."LINE.EXT")') >= 0, true);
  assert.equal(tools.indexOf('name: "get_kpi_why_down"') >= 0, true);
  assert.equal(evalSrc.indexOf("get_kpi_why_down") >= 0, true);
  assert.equal(evalSrc.indexOf("why is this down") >= 0, true);
  assert.equal(page.indexOf("WhyDownChip") >= 0, true);
  assert.equal(page.indexOf("data-bi-why-down") >= 0 || page.indexOf("WhyDownChip") >= 0, true);
  assert.equal(brief.indexOf("WhyDownChip") >= 0, true);
  assert.equal(sales.indexOf("WhyDownChip") >= 0, true);
  assert.equal(tools.indexOf("applyScorecardWhyDownHouse") >= 0, true);
  assert.equal(tools.indexOf("overlayWhyDownAskPayload") >= 0, true);
  assert.equal(tools.indexOf("visibleHref") >= 0, true);
  assert.equal(tools.indexOf("/executive-scorecards/sales") >= 0, true);
  assert.equal(tools.indexOf("example.com"), -1);
  assert.equal(tools.indexOf("your-dashboard-url"), -1);
  const askMike = read("app/components/AskMike.tsx");
  assert.equal(askMike.indexOf("formatAskMikeScopeNote") >= 0, true);
  assert.equal(askMike.indexOf("askMikeDemoEnabled") >= 0, true);
  assert.equal(askMike.indexOf("salesman \" +") >= 0 || askMike.indexOf("salesman \"+") >= 0, false);
  assert.equal(askMike.indexOf("Tenant data · year ") === -1, true);
  const salesman360 = read("app/lib/mikes360/salesman360.ts");
  assert.equal(salesman360.indexOf("resolveInformSalesman") >= 0, true);
});
