import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { emptyManagerStrip, type CollectionsManagerStripPayload } from "./managerStrip";
import {
  buildCollectionsHomepageKpis,
  collectionsHomepageActions,
  collectionsHomepageKpiCards,
  collectionsHomepageTileIds,
  collectionsHomepageTiles,
  emptyCollectionsHomepageKpis,
  formatCollectionsHomepageCount,
  formatCollectionsHomepageMoney,
} from "./homepage";
import { COLLECTIONS_HOME_HREF, COLLECTIONS_LANDING_HREF } from "./routes";

const here = dirname(fileURLToPath(import.meta.url));

function stripWith(partial: Partial<CollectionsManagerStripPayload>): CollectionsManagerStripPayload {
  const empty = emptyManagerStrip();
  return {
    ...empty,
    ...partial,
  };
}

test("Collections landing is /collections; aging stays at /collections/homepage", function () {
  const page = readFileSync(join(here, "../../collections/page.tsx"), "utf8");
  const aging = readFileSync(join(here, "../../collections/homepage/page.tsx"), "utf8");
  assert.equal(COLLECTIONS_LANDING_HREF, "/collections");
  assert.equal(COLLECTIONS_HOME_HREF, "/collections/homepage");
  assert.ok(page.indexOf("CollectionsHomepage") >= 0);
  assert.ok(page.indexOf("redirect(") < 0);
  assert.ok(page.indexOf("coming soon") < 0);
  assert.ok(aging.indexOf("CollectionsAgingCards") >= 0);
  assert.ok(aging.indexOf("CollectionsPageFrame") >= 0);
});

test("homepage KPIs reuse manager-strip aging, PTP, letters, tasks, over-promise", function () {
  const kpis = buildCollectionsHomepageKpis(
    stripWith({
      aging: {
        available: true,
        source: "aging-api",
        asOf: "2026-09-18",
        buckets: [],
        totalBalance: 12500.5,
        note: null,
      },
      openPtp: { available: true, count: 3, amount: 4200, note: null },
      lettersSent: { available: true, count: 7, amount: 0, note: null },
      overdueFollowUps: { available: true, count: 4, amount: 900, note: null },
      exceedingPromise: { available: true, count: 2, amount: 1500, note: "2 customers" },
    })
  );
  assert.equal(kpis.pastDueAmount, 12500.5);
  assert.equal(kpis.openPtpAmount, 4200);
  assert.equal(kpis.openPtpCount, 3);
  assert.equal(kpis.lettersSent, 7);
  assert.equal(kpis.tasksDue, 4);
  assert.equal(kpis.overPromiseCount, 2);
  assert.equal(kpis.overPromiseAmount, 1500);
  assert.equal(formatCollectionsHomepageCount(kpis.lettersSent), "7");
  assert.equal(formatCollectionsHomepageMoney(kpis.openPtpAmount), "$4,200");
  assert.equal(formatCollectionsHomepageCount(null), "—");
  assert.equal(formatCollectionsHomepageMoney(null), "—");
  const home = readFileSync(join(here, "../../components/collections/CollectionsHomepage.tsx"), "utf8");
  const css = readFileSync(join(here, "../../globals.css"), "utf8");
  assert.match(home, /collections-kpi-past-due/);
  assert.match(home, /clamp\(/);
  assert.match(home, /collections-kpi-value break-words/);
  assert.match(css, /html\[data-theme="light"\] \.collections-kpi-value/);
});

test("unavailable strip cells stay empty instead of zero", function () {
  const kpis = buildCollectionsHomepageKpis(emptyManagerStrip());
  assert.deepEqual(kpis, emptyCollectionsHomepageKpis());
  assert.equal(buildCollectionsHomepageKpis(null).pastDueAmount, null);
});

test("homepage launch cards surface Collections modules including Ask Mike", function () {
  const tiles = collectionsHomepageTiles(emptyCollectionsHomepageKpis());
  assert.deepEqual(collectionsHomepageTileIds(tiles), [
    "aging",
    "task-list",
    "collectors",
    "over-promise",
    "letters",
    "letter-types",
    "letterhead",
    "notes",
    "ask-mike",
  ]);
  const cards = collectionsHomepageKpiCards(emptyCollectionsHomepageKpis());
  assert.deepEqual(
    cards.map(function (card) {
      return card.id;
    }),
    ["past-due", "open-ptp", "letters-sent", "tasks-due", "over-promise"]
  );
  assert.equal(cards[0].href, COLLECTIONS_HOME_HREF);
  assert.equal(cards[0].title, "Open AR $");
  assert.equal(cards[2].title, "Print packs");
  assert.match(cards[2].subtitle, /Print packs in letter history/);
  const agingTile = tiles.find(function (tile) {
    return tile.id === "aging";
  });
  const lettersTile = tiles.find(function (tile) {
    return tile.id === "letters";
  });
  assert.equal(agingTile && agingTile.metricLabel, "open AR");
  assert.equal(lettersTile && lettersTile.metricLabel, "print packs");
  const stripUi = readFileSync(join(here, "../../components/CollectionsManagerStrip.tsx"), "utf8");
  assert.match(stripUi, /label="Print packs"/);
  assert.doesNotMatch(stripUi, /Letters sent/);
  assert.doesNotMatch(stripUi, /min-w-\[56rem\]/);
  assert.match(stripUi, /flex flex-wrap items-stretch gap-2/);
  const actions = collectionsHomepageActions();
  assert.ok(
    actions.some(function (action) {
      return action.askMike === true;
    })
  );
  assert.ok(
    tiles.some(function (tile) {
      return tile.askMike === true && tile.name === "Ask Mike Collections";
    })
  );
});
