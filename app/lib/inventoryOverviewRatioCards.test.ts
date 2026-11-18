import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import { KpiSkelBar, KpiSkeleton } from "../components/DashLoadStates";
import DashSliceRetry from "../components/DashSliceRetry";
import {
  INVENTORY_OVERVIEW_RATIO_KPI,
  inventoryOverviewRatioCardView,
  inventoryOverviewRatioCardsReady,
  inventoryOverviewRatioKpiCards,
} from "./inventoryOverviewRatioCards";
import { DASH_SLICES_ERROR } from "./dashSliceLoad";
import { contrastRatio, DARK_THEME_TOKENS, LIGHT_HIERARCHY, LIGHT_THEME_TOKENS } from "./theme/appearance";
import { HIERARCHY_DEFAULTS } from "./theme/hierarchy";
import { mergeCoreSlices } from "./useCoreThenSlices";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

/** Observed on askmike.tools tenant yb, 2026-11-10. Inventory $4.12M both times. */
const CORE_FLASH = { gmroi: 1.92, turns: 9.93, totalValue: 4120000 };
const SETTLED = { gmroi: 1.63, turns: 8.56, totalValue: 4120000 };

(globalThis as { React?: typeof React }).React = React;

function paintedRatioText(
  data: Parameters<typeof inventoryOverviewRatioCardView>[0],
  extras?: Parameters<typeof inventoryOverviewRatioKpiCards>[1]
) {
  const cards = inventoryOverviewRatioKpiCards(data, extras);
  return cards
    .map(function (card) {
      const value = card.valuePending
        ? renderToStaticMarkup(createElement(KpiSkelBar, { strong: true, className: "inline-block" }))
        : card.failed
          ? DASH_SLICES_ERROR
          : card.value;
      return card.title + " " + card.subtitle + " " + value;
    })
    .join(" | ");
}

test("core first-paint GMROI/turns stay in skeleton even when the payload still has the flash numbers", function () {
  const core = { partial: "core" as const, kpis: CORE_FLASH };
  assert.equal(inventoryOverviewRatioCardsReady(core), false);
  assert.deepEqual(inventoryOverviewRatioCardView(core), { kind: "skeleton" });
  const cards = inventoryOverviewRatioKpiCards(core);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].title, "GMROI (annualized)");
  assert.equal(cards[1].title, "Inventory turns");
  assert.equal(cards[0].subtitle, INVENTORY_OVERVIEW_RATIO_KPI[0].subtitle);
  assert.equal(cards[1].subtitle, INVENTORY_OVERVIEW_RATIO_KPI[1].subtitle);
  assert.equal(cards[0].valuePending, true);
  assert.equal(cards[1].valuePending, true);
  assert.equal(cards[0].failed, false);
  assert.equal(cards[1].failed, false);
  assert.equal(cards[0].value, "");
  assert.equal(cards[1].value, "");
  const html = paintedRatioText(core);
  assert.match(html, /GMROI \(annualized\)/);
  assert.match(html, /Inventory turns/);
  assert.match(html, /12-week GP/);
  assert.match(html, /12-week sales/);
  assert.equal(html.indexOf("1.92"), -1);
  assert.equal(html.indexOf("9.93"), -1);
  assert.equal(html.indexOf("1.63"), -1);
  assert.equal(html.indexOf("8.56"), -1);
  assert.match(html, /bg-m-skel-strong/);
  assert.match(html, /motion-safe:animate-pulse/);
});

test("null data and missing payload never count as ready", function () {
  assert.equal(inventoryOverviewRatioCardsReady(null), false);
  assert.equal(inventoryOverviewRatioCardsReady(undefined), false);
  assert.deepEqual(inventoryOverviewRatioCardView(null), { kind: "skeleton" });
  assert.deepEqual(inventoryOverviewRatioCardView(undefined), { kind: "skeleton" });
  assert.equal(inventoryOverviewRatioKpiCards(null)[0].valuePending, true);
});

test("settled SKU-bundle figures paint after slices merge, matching the GMROI page", function () {
  const merged = mergeCoreSlices(
    { partial: "core", kpis: { totalValue: 4120000, gmroi: null, turns: null } },
    { kpis: SETTLED }
  );
  assert.equal(merged.partial, "full");
  assert.equal(inventoryOverviewRatioCardsReady(merged), true);
  assert.deepEqual(inventoryOverviewRatioCardView(merged), {
    kind: "values",
    gmroi: "1.63",
    turns: "8.56",
  });
  const cards = inventoryOverviewRatioKpiCards(merged);
  assert.equal(cards[0].valuePending, false);
  assert.equal(cards[1].valuePending, false);
  assert.equal(cards[0].failed, false);
  assert.equal(cards[1].failed, false);
  assert.equal(cards[0].value, "1.63");
  assert.equal(cards[1].value, "8.56");
  const html = paintedRatioText(merged);
  assert.match(html, /1\.63/);
  assert.match(html, /8\.56/);
  assert.equal(html.indexOf("1.92"), -1);
  assert.equal(html.indexOf("9.93"), -1);
  assert.equal(html.indexOf("bg-m-skel"), -1);
});

test("cached full payload can show ratios while slices refresh; filling core cannot", function () {
  const cachedFull = { partial: "full" as const, kpis: SETTLED };
  assert.equal(inventoryOverviewRatioCardsReady(cachedFull), true);
  assert.match(paintedRatioText(cachedFull), /1\.63/);

  const fillingCore = { partial: "core" as const, kpis: CORE_FLASH };
  assert.equal(inventoryOverviewRatioCardsReady(fillingCore), false);
  assert.equal(paintedRatioText(fillingCore).indexOf("1.92"), -1);
});

test("a failed slice clears valuePending and shows the quiet error, never flash figures", function () {
  const core = { partial: "core" as const, kpis: { totalValue: 4120000, gmroi: null, turns: null } };
  assert.deepEqual(inventoryOverviewRatioCardView(core, { slicesFailed: true }), { kind: "error" });
  const cards = inventoryOverviewRatioKpiCards(core, { slicesFailed: true });
  assert.equal(cards[0].valuePending, false);
  assert.equal(cards[1].valuePending, false);
  assert.equal(cards[0].failed, true);
  assert.equal(cards[1].failed, true);
  assert.equal(cards[0].value, "");
  assert.equal(cards[1].value, "");
  const flash = { partial: "core" as const, kpis: CORE_FLASH };
  const flashCards = inventoryOverviewRatioKpiCards(flash, { slicesFailed: true });
  assert.equal(flashCards[0].failed, true);
  assert.equal(flashCards[0].value, "");
  const html = paintedRatioText(flash, { slicesFailed: true });
  assert.match(html, /Couldn(?:'|’)t load this section/);
  assert.equal(html.indexOf("1.92"), -1);
  const retryHtml = renderToStaticMarkup(
    createElement(DashSliceRetry, { onRetry: function () {}, kicker: "GMROI (annualized)" })
  );
  assert.match(retryHtml, /text-alert-critical/);
  assert.match(retryHtml, />Retry</);
  assert.match(retryHtml, /Couldn(?:'|&#x27;|&apos;)t load this section/);
  assert.equal(retryHtml.indexOf("1.92"), -1);
});

test("Couldn't load error ink meets 4.5:1 in Light and Dark at card surfaces", function () {
  assert.equal(DASH_SLICES_ERROR, "Couldn't load this section.");
  assert.ok(contrastRatio(LIGHT_HIERARCHY["alert-critical"].hex, LIGHT_THEME_TOKENS.card) >= 4.5, "light card");
  assert.ok(contrastRatio(LIGHT_HIERARCHY["alert-critical"].hex, LIGHT_THEME_TOKENS.dark) >= 4.5, "light page");
  assert.ok(contrastRatio(HIERARCHY_DEFAULTS["alert-critical"].hex, DARK_THEME_TOKENS.card) >= 4.5, "dark card");
  assert.ok(contrastRatio(HIERARCHY_DEFAULTS["alert-critical"].hex, DARK_THEME_TOKENS.dark) >= 4.5, "dark page");
  const kpi = readRepo("app/components/KPICard.tsx");
  assert.match(kpi, /text-alert-critical/);
  assert.match(kpi, /DASH_SLICES_ERROR/);
  const retry = readRepo("app/components/DashSliceRetry.tsx");
  assert.match(retry, /text-alert-critical/);
  assert.doesNotMatch(retry, /hidden (sm|md|lg):/);
  assert.doesNotMatch(kpi, /valueError[\s\S]{0,400}hidden (sm|md|lg):/);
});

test("cached settled ratios stay on screen if a later slice refresh fails", function () {
  const cachedFull = { partial: "full" as const, kpis: SETTLED };
  const cards = inventoryOverviewRatioKpiCards(cachedFull, { slicesFailed: true });
  assert.equal(cards[0].failed, false);
  assert.equal(cards[0].valuePending, false);
  assert.equal(cards[0].value, "1.63");
  assert.equal(cards[1].value, "8.56");
});

test("Overview page holds GMROI/turns labels with valuePending until the ratio view is ready", function () {
  const page = readRepo("app/inventory-dash/overview/page.tsx");
  assert.match(page, /inventoryOverviewRatioKpiCards/);
  assert.match(page, /valuePending=\{card\.valuePending\}/);
  assert.match(page, /valueError=\{card\.failed\}/);
  assert.match(page, /onRetry=\{card\.failed \? retry : undefined\}/);
  assert.match(page, /value=\{card\.value\}/);
  assert.equal(page.indexOf("fmtTurns(kpis.gmroi"), -1);
  assert.equal(page.indexOf("fmtTurns(kpis.turns"), -1);
  assert.equal(page.indexOf("<KpiSkeleton />"), -1);
  const kpi = readRepo("app/components/KPICard.tsx");
  assert.match(kpi, /valuePending/);
  assert.match(kpi, /KpiSkelBar/);
  assert.match(kpi, /Loading " \+ title/);
  const skel = readRepo("app/components/DashLoadStates.tsx");
  const kpiSkelFn = skel.slice(skel.indexOf("export function KpiSkeleton"), skel.indexOf("export function KpiSkeletonGrid"));
  assert.match(kpiSkelFn, /KpiSkelBar/);
  assert.match(skel, /bg-m-skel/);
  assert.match(skel, /bg-m-skel-strong/);
  assert.match(skel, /motion-safe:animate-pulse/);
  assert.equal(kpiSkelFn.indexOf("bg-white/10"), -1);
  assert.equal(kpiSkelFn.indexOf("bg-white/15"), -1);
  const css = readRepo("app/globals.css");
  assert.match(css, /--m-skel:\s*255 255 255/);
  assert.match(css, /--m-skel-fill:\s*0\.1/);
  assert.match(css, /--m-skel-fill-strong:\s*0\.15/);
  assert.match(css, /html\[data-theme="light"\][\s\S]*--m-skel:\s*var\(--m-text-muted\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("inventory core withholds GMROI/turns and does not publish invoice-all ratios", function () {
  const src = readRepo("app/lib/inventoryOverviewCore.ts");
  assert.equal(src.indexOf("skuInventoryRatios"), -1);
  assert.match(src, /gmroi:\s*null/);
  assert.match(src, /turns:\s*null/);
  assert.match(src, /TRIM\(v\.tenant_id::text\) = ANY\(\$\{tenantTags\}::text\[\]\)/);
  assert.match(src, /TRIM\(d\.tenant_id::text\) = ANY\(\$\{tenantTags\}::text\[\]\)/);
  assert.doesNotMatch(src, /tenant_id::text\)\s+IS NULL/);
  const route = readRepo("app/api/inventory/overview/core/route.ts");
  assert.match(route, /requireApiTenant/);
  assert.match(route, /loadInventoryOverviewCore\(scoped\.companyTag\)/);
});

test("KpiSkeleton bars use theme tokens and keep the compact card size", function () {
  const html = renderToStaticMarkup(createElement(KpiSkeleton));
  assert.match(html, /bg-m-skel/);
  assert.match(html, /bg-m-skel-strong/);
  assert.match(html, /motion-safe:animate-pulse/);
  assert.match(html, /h-\[5\.5rem\]/);
  assert.equal(html.indexOf("bg-white/10"), -1);
  assert.equal(html.indexOf("1.92"), -1);
});
