import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { overlayProductLineAlias, overlaySalesmanName, overlaySku } from "../demo/overlay";
import { whyDownContextFromFilters } from "../bi/whyDown";
import { askMikeDemoEnabled, formatAskMikeScopeNote } from "./scopeNote";

test("Ask Mike Demo scope note skips all-filters and overlays Why salesman", function () {
  const broken = "Tenant data · year all · month all · salesman all · branch all";
  const house = formatAskMikeScopeNote({
    demoMode: true,
    year: "all",
    month: "all",
    salesman: "all",
    branch: "all",
  });
  assert.equal(house, "Mike's Supply House");
  assert.notEqual(house, broken);
  assert.equal(house.indexOf("salesman all"), -1);

  const liveHouse = formatAskMikeScopeNote({
    demoMode: false,
    year: "all",
    month: "all",
    salesman: "all",
    branch: "all",
  });
  assert.equal(liveHouse, "Tenant data");
  assert.equal(liveHouse.indexOf("salesman all"), -1);

  const why = whyDownContextFromFilters(
    "invoice-variance",
    "invoice_sales",
    "mom",
    { year: "all", month: "all", salesman: "all" },
    { entityKind: "salesman", entityId: "NATHAN WEISS", entityName: overlaySalesmanName("NATHAN WEISS") }
  );
  const scoped = formatAskMikeScopeNote({
    demoMode: true,
    year: "all",
    month: "all",
    salesman: "all",
    branch: "all",
    whyDownContext: why,
  });
  assert.equal(scoped, "Mike's Supply House · " + overlaySalesmanName("NATHAN WEISS"));
  assert.equal(scoped.indexOf("NATHAN"), -1);
  assert.equal(scoped.indexOf("salesman all"), -1);

  const sidebar = formatAskMikeScopeNote({
    demoMode: true,
    year: "2026",
    month: "9",
    salesman: "NATHAN WEISS",
    branch: "all",
  });
  assert.equal(sidebar, "Mike's Supply House · 2026 · Sep · " + overlaySalesmanName("NATHAN WEISS"));
  assert.equal(sidebar.indexOf("NATHAN"), -1);

  const brands = formatAskMikeScopeNote({
    demoMode: true,
    year: "2026",
    month: "9",
    productLine: "AMAZON",
    product: "3M-1700-3/4X60FT",
  });
  assert.equal(brands.indexOf("AMAZON"), -1);
  assert.equal(brands.indexOf("3M"), -1);
  assert.ok(brands.indexOf(overlayProductLineAlias("AMAZON")) >= 0);
  assert.ok(brands.indexOf(overlaySku("3M-1700-3/4X60FT")) >= 0);
});

test("Ask Mike Demo subtitle gate prefers cookie over a stale session flag", function () {
  assert.equal(
    askMikeDemoEnabled({ isMaster: true, sessionDemoMode: false, cookieValue: "1" }),
    true
  );
  assert.equal(
    askMikeDemoEnabled({ isMaster: true, sessionDemoMode: true, cookieValue: "0" }),
    false
  );
  assert.equal(
    askMikeDemoEnabled({ isMaster: true, sessionDemoMode: false, hint: true }),
    true
  );
  assert.equal(askMikeDemoEnabled({ isMaster: false, sessionDemoMode: true, cookieValue: "1" }), false);
  assert.equal(askMikeDemoEnabled({ pending: true, hint: true, cookieValue: "" }), true);

  const informWhy = whyDownContextFromFilters(
    "invoice-variance",
    "invoice_sales",
    "mom",
    { year: "all", month: "all", salesman: "all" },
    { entityKind: "salesman", entityId: "NATHAN WEISS", entityName: "NATHAN WEISS" }
  );
  const fromId = formatAskMikeScopeNote({
    demoMode: askMikeDemoEnabled({ isMaster: true, sessionDemoMode: false, cookieValue: "1" }),
    year: "all",
    month: "all",
    salesman: "all",
    branch: "all",
    whyDownContext: informWhy,
  });
  assert.equal(fromId, "Mike's Supply House · " + overlaySalesmanName("NATHAN WEISS"));
  assert.equal(fromId.indexOf("Tenant data"), -1);
  assert.equal(fromId.indexOf("year all"), -1);
});

test("Ask Mike drawer wires cookie/session Demo and pending Why into the subtitle", function () {
  const src = readFileSync(join(process.cwd(), "app/components/AskMike.tsx"), "utf8");
  assert.match(src, /askMikeDemoEnabled/);
  assert.match(src, /readRawClientDemoValue/);
  assert.match(src, /formatAskMikeScopeNote/);
  assert.match(src, /scopeWhy \|\| pendingWhyDownContext/);
  assert.match(src, /data-testid="ask-mike-scope"/);
  assert.equal(src.indexOf("Tenant data · year "), -1);
  assert.equal(src.indexOf("salesman \" +"), -1);
});

test("Ask Mike CRM and Collections keep their existing subtitles", function () {
  assert.match(
    formatAskMikeScopeNote({ surface: "crm", contextNote: "Acme" }),
    /Ask Mike CRM|Acme · live tenant accounts/
  );
  assert.match(
    formatAskMikeScopeNote({ surface: "collections" }),
    /Ask Mike Collections · live tenant AR/
  );
});
