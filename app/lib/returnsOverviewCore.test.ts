import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import { UiError } from "../components/UiStates";
import { formatCount, formatMoney } from "./format/display";
import { PUBLIC_UI_ERROR_MESSAGE } from "./http/publicErrorMessage";
import {
  RETURNS_CORE_QUERY_CONTRACT,
  RETURNS_QTY_SQL,
  returnsOverviewScanWindow,
} from "./returnsOverviewCore";
import {
  RETURNS_OVERVIEW_ERROR,
  returnsOverviewCustomerError,
  returnsOverviewErrorJson,
} from "./returnsOverviewMode";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("returns core contract stays chrome-first and cheap", function () {
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.usesRegexpReplace, false);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.usesCreateIndex, false);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.driveFromInvoiceHeader, true);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.scanKpiWindowOnly, true);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.deferChartsAndCatalogs, true);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.invDatePredicate, "h.inv_date::date");
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.noMaterializedLineCte, true);
  assert.equal(RETURNS_CORE_QUERY_CONTRACT.singlePassKpis, true);
  assert.equal(RETURNS_QTY_SQL.indexOf("REGEXP"), -1);
});

test("returns core module drives from invoice_h and skips REGEXP / CREATE INDEX", function () {
  const src = readRepo("app/lib/returnsOverviewCore.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(src.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(src.indexOf('ON d."INVOICE#" = h.invoice_num') >= 0, true);
  assert.equal(src.indexOf("UPPER(RIGHT(TRIM(h.invoice_num), 1)) <> 'V'") >= 0, true);
  assert.equal(src.indexOf("TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(src.indexOf("trailingScoreMonths"), -1);
  assert.equal(src.indexOf("MONTHLY_MONTHS"), -1);
  assert.equal(src.indexOf("loadReturnLines"), -1);
});

test("returns core does not MATERIALIZE every 3-year invoice line", function () {
  const src = readRepo("app/lib/returnsOverviewCore.ts");
  assert.equal(src.indexOf("WITH lines AS MATERIALIZED"), -1);
  assert.equal(src.indexOf("AS MATERIALIZED"), -1);
  assert.equal(src.indexOf("UNION ALL"), -1);
  assert.equal(src.indexOf("COUNT(*) FILTER (WHERE qty < 0") >= 0, true);
  assert.equal(src.indexOf("COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0") >= 0, true);
});

test("3-year Overview scan still covers the sidebar filter window for Return $ / lines", function () {
  const scan = returnsOverviewScanWindow({
    startDate: "2024-01-01",
    endDate: "2026-11-10",
    kpiStart: "2026-01-01",
    kpiEnd: "2026-11-10",
    prevStart: "2025-01-01",
    prevEnd: "2025-11-10",
  });
  assert.equal(scan.scanStart, "2024-01-01");
  assert.equal(scan.scanEnd, "2026-11-10");
  const src = readRepo("app/lib/returnsOverviewCore.ts");
  assert.equal(src.indexOf("q.startDate") >= 0, true);
  assert.equal(src.indexOf("q.endDate") >= 0, true);
  assert.equal(formatMoney(2693339.1, { compact: true }), "$2.69M");
  assert.equal(formatCount(4717), "4,717");
});

test("returns core route stays a thin lambda on the slim loader", function () {
  const src = readRepo("app/api/returns/overview/core/route.ts");
  assert.equal(src.indexOf("loadReturnsOverviewCore") >= 0, true);
  assert.equal(src.indexOf('from "../../../../lib/returnsLib"'), -1);
  assert.equal(src.indexOf("maxDuration = 15") >= 0, true);
});

test("Returns Overview 500 JSON is generic and never the raw exception", function () {
  const raw = "canceling statement due to statement timeout";
  assert.equal(RETURNS_OVERVIEW_ERROR, "Couldn't load this chart. Retry");
  assert.deepEqual(returnsOverviewErrorJson(), { error: RETURNS_OVERVIEW_ERROR });
  assert.equal(JSON.stringify(returnsOverviewErrorJson()).indexOf(raw), -1);
  assert.equal(returnsOverviewCustomerError({ error: raw }), RETURNS_OVERVIEW_ERROR);
  assert.equal(returnsOverviewCustomerError({ error: raw }).indexOf("statement timeout"), -1);
  assert.equal(returnsOverviewCustomerError(null, { name: "AbortError", message: "aborted" }), null);
  const core = readRepo("app/api/returns/overview/core/route.ts");
  const slices = readRepo("app/api/returns/overview/route.ts");
  assert.equal(core.indexOf("error: e.message"), -1);
  assert.equal(slices.indexOf("error: e.message"), -1);
  assert.equal(core.indexOf("returnsOverviewErrorJson") >= 0, true);
  assert.equal(slices.indexOf("returnsOverviewErrorJson") >= 0, true);
  assert.equal(core.indexOf("logReturnsOverviewError") >= 0, true);
  assert.equal(slices.indexOf("logReturnsOverviewError") >= 0, true);
});

test("Returns Overview error box keeps filters and offers Retry", function () {
  const page = readRepo("app/returns-dash/overview/page.tsx");
  const hook = readRepo("app/lib/useCoreThenSlices.ts");
  const errorStart = page.indexOf("if (error && !data)");
  assert.equal(errorStart >= 0, true);
  const errorBlock = page.slice(errorStart, page.indexOf("const kpis"));
  assert.match(errorBlock, /ReturnsFilters/);
  assert.match(errorBlock, /query\.customer/);
  assert.match(errorBlock, /query\.product/);
  assert.match(errorBlock, /onRetry=\{retry\}/);
  assert.match(page, /errorMessage:\s*RETURNS_OVERVIEW_ERROR/);
  assert.match(hook, /function retry\(/);
  assert.match(hook, /\[coreUrl, slicesUrl, retryNonce, customerError\]/);
  assert.match(hook, /function retry\([\s\S]*skipCacheRef\.current = true/);
  const html = renderToStaticMarkup(
    createElement(UiError, {
      error: RETURNS_OVERVIEW_ERROR,
      onRetry: function () {},
    })
  );
  assert.match(html, /<button type="button"/);
  assert.match(html, />Retry</);
  assert.equal(html.indexOf("statement timeout"), -1);
  assert.equal(html.indexOf("canceling statement"), -1);
});

test("raw database error text is never rendered on Returns Overview retry chrome", function () {
  const raw = "canceling statement due to statement timeout";
  const html = renderToStaticMarkup(
    createElement(UiError, {
      error: RETURNS_OVERVIEW_ERROR,
      onRetry: function () {},
    })
  );
  assert.equal(html.indexOf(raw), -1);
  assert.equal(html.indexOf("57014"), -1);
  assert.match(html, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(html, /Couldn(?:'|&#x27;|&apos;)t load this chart/);
});
