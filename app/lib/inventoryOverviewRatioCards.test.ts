import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import { KpiSkeleton } from "../components/DashLoadStates";
import {
  inventoryOverviewRatioCardView,
  inventoryOverviewRatioCardsReady,
} from "./inventoryOverviewRatioCards";
import { mergeCoreSlices } from "./useCoreThenSlices";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

/** Observed on askmike.tools tenant yb, 2026-11-10. Inventory $4.12M both times. */
const CORE_FLASH = { gmroi: 1.92, turns: 9.93, totalValue: 4120000 };
const SETTLED = { gmroi: 1.63, turns: 8.56, totalValue: 4120000 };

(globalThis as { React?: typeof React }).React = React;

function paintedRatioText(data: Parameters<typeof inventoryOverviewRatioCardView>[0]) {
  const view = inventoryOverviewRatioCardView(data);
  if (view.kind === "skeleton") {
    return renderToStaticMarkup(createElement(KpiSkeleton)) + renderToStaticMarkup(createElement(KpiSkeleton));
  }
  return view.gmroi + " " + view.turns;
}

test("core first-paint GMROI/turns stay in skeleton even when the payload still has the flash numbers", function () {
  const core = { partial: "core" as const, kpis: CORE_FLASH };
  assert.equal(inventoryOverviewRatioCardsReady(core), false);
  assert.deepEqual(inventoryOverviewRatioCardView(core), { kind: "skeleton" });
  const html = paintedRatioText(core);
  assert.equal(html.indexOf("1.92"), -1);
  assert.equal(html.indexOf("9.93"), -1);
  assert.equal(html.indexOf("1.63"), -1);
  assert.equal(html.indexOf("8.56"), -1);
  assert.match(html, /animate-pulse/);
  assert.match(html, /bg-m-card/);
  assert.match(html, /border-m-border/);
  assert.match(html, /bg-white\/10/);
  assert.equal(html.indexOf("h-[7.5rem]"), -1);
  assert.match(html, /h-\[5\.5rem\]/);
});

test("null data and missing payload never count as ready", function () {
  assert.equal(inventoryOverviewRatioCardsReady(null), false);
  assert.equal(inventoryOverviewRatioCardsReady(undefined), false);
  assert.deepEqual(inventoryOverviewRatioCardView(null), { kind: "skeleton" });
  assert.deepEqual(inventoryOverviewRatioCardView(undefined), { kind: "skeleton" });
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
  const html = paintedRatioText(merged);
  assert.equal(html, "1.63 8.56");
  assert.equal(html.indexOf("1.92"), -1);
  assert.equal(html.indexOf("9.93"), -1);
});

test("cached full payload can show ratios while slices refresh; filling core cannot", function () {
  const cachedFull = { partial: "full" as const, kpis: SETTLED };
  assert.equal(inventoryOverviewRatioCardsReady(cachedFull), true);
  assert.equal(paintedRatioText(cachedFull), "1.63 8.56");

  const fillingCore = { partial: "core" as const, kpis: CORE_FLASH };
  assert.equal(inventoryOverviewRatioCardsReady(fillingCore), false);
  assert.equal(paintedRatioText(fillingCore).indexOf("1.92"), -1);
});

test("Overview page holds GMROI/turns on KpiSkeleton until the ratio view is ready", function () {
  const page = readRepo("app/inventory-dash/overview/page.tsx");
  assert.match(page, /inventoryOverviewRatioCardView/);
  assert.match(page, /ratioView\.kind === "skeleton"/);
  assert.match(page, /<KpiSkeleton \/>/);
  assert.match(page, /value=\{ratioView\.gmroi\}/);
  assert.match(page, /value=\{ratioView\.turns\}/);
  assert.equal(page.indexOf("fmtTurns(kpis.gmroi"), -1);
  assert.equal(page.indexOf("fmtTurns(kpis.turns"), -1);
  assert.equal(page.indexOf("KpiSkeleton tall"), -1);
  const skel = readRepo("app/components/DashLoadStates.tsx");
  assert.match(skel, /border-m-border bg-m-card/);
  assert.match(skel, /bg-white\/10/);
  assert.match(skel, /animate-pulse/);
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
