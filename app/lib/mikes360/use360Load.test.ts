import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatLocalDateTime } from "../format/display";
import { mikes360LoadMode } from "./assemble";
import {
  apply360Fetch,
  entitySelectedOn360Url,
  errorFrom360Payload,
  fail360Fetch,
  merge360,
  progressive360Urls,
  withSkipNarrative,
} from "./use360Load";

test("withSkipNarrative adds the flag to an empty query", function () {
  assert.equal(withSkipNarrative(""), "?skipNarrative=1");
});

test("withSkipNarrative appends to an existing query", function () {
  assert.equal(withSkipNarrative("?salesman=Lee"), "?salesman=Lee&skipNarrative=1");
});

test("withSkipNarrative does not duplicate the flag", function () {
  assert.equal(withSkipNarrative("?skipNarrative=1"), "?skipNarrative=1");
});

test("empty Customer 360 URL does not fetch a chooser list", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/mikes360/use360Load.ts"), "utf8");
  assert.match(src, /if \(!url\)/);
  assert.match(src, /fromCache/);
  assert.match(src, /cachedAt/);
  assert.match(src, /filling/);
  assert.match(src, /setFilling\(false\)/);
  assert.match(src, /retryNonce/);
  assert.match(src, /if \(!prev\) return null/);
  assert.doesNotMatch(src, /entitySelectedOn360Url\(url\) \? \{\} : prev/);
});

test("entitySelectedOn360Url ignores salesman on customer/vendor list filters", function () {
  assert.equal(entitySelectedOn360Url("/api/mikes-360/customer?skipNarrative=1&salesman=Lee"), false);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/customer?customer=1001&skipNarrative=1"), true);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/vendor?salesman=Lee&skipNarrative=1"), false);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/vendor?vendor=ACME&skipNarrative=1"), true);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/salesman?skipNarrative=1"), false);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/salesman?salesman=Lee&skipNarrative=1"), true);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/product?skipNarrative=1"), false);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/product?productLine=Wire&skipNarrative=1"), false);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/product?product=ABC&skipNarrative=1"), true);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/product?prod=ABC&skipNarrative=1"), true);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/product-line?skipNarrative=1"), false);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/product-line?productLine=PIPE&skipNarrative=1"), true);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/product-line?productLine=PIPE,VALVE&skipNarrative=1"), false);
  assert.equal(entitySelectedOn360Url("/api/mikes-360/product-line?priceGroup=PG1&skipNarrative=1"), false);
});

test("progressive360Urls only splits when an entity is selected", function () {
  assert.deepEqual(progressive360Urls("/api/mikes-360/customer?skipNarrative=1"), { core: "", slices: "" });
  assert.deepEqual(progressive360Urls("/api/mikes-360/customer?customer=1001&skipNarrative=1"), {
    core: "/api/mikes-360/customer?customer=1001&skipNarrative=1&core=1",
    slices: "/api/mikes-360/customer?customer=1001&skipNarrative=1&slices=1",
  });
  assert.deepEqual(progressive360Urls("/api/mikes-360/product?skipNarrative=1&productLine=Wire"), {
    core: "",
    slices: "",
  });
  assert.deepEqual(progressive360Urls("/api/mikes-360/product?product=ABC&skipNarrative=1"), {
    core: "/api/mikes-360/product?product=ABC&skipNarrative=1&core=1",
    slices: "/api/mikes-360/product?product=ABC&skipNarrative=1&slices=1",
  });
  assert.deepEqual(progressive360Urls("/api/mikes-360/product-line?productLine=PIPE&skipNarrative=1"), {
    core: "/api/mikes-360/product-line?productLine=PIPE&skipNarrative=1&core=1",
    slices: "/api/mikes-360/product-line?productLine=PIPE&skipNarrative=1&slices=1",
  });
  assert.deepEqual(progressive360Urls("/api/mikes-360/product-line?productLine=PIPE,VALVE&skipNarrative=1"), {
    core: "",
    slices: "",
  });
});

test("360 loading chrome uses layout skeletons and a visible timestamp", function () {
  const shell = readFileSync(join(process.cwd(), "app/components/mikes360/shell.tsx"), "utf8");
  assert.match(shell, /DashPageSkeleton/);
  assert.match(shell, /Reading the books… KPIs first/);
  assert.match(shell, /Mikes360Trust/);
  assert.match(shell, /data-testid="data-timestamp"|DataTimestamp/);
  const customer = readFileSync(join(process.cwd(), "app/mikes-360/customer/page.tsx"), "utf8");
  assert.match(customer, /Mikes360Trust/);
  assert.match(customer, /Mikes360SliceGate/);
  assert.doesNotMatch(customer, /Loading \{identity\.name/);
  const loader = readFileSync(join(process.cwd(), "app/lib/mikes360/customer360.ts"), "utf8");
  assert.match(loader, /pickAsOfStamp/);
  assert.match(loader, /asOf:/);
  const stamp = readFileSync(join(process.cwd(), "app/components/DashLoadStates.tsx"), "utf8");
  assert.doesNotMatch(stamp, /As of —/);
  const kpis = readFileSync(join(process.cwd(), "app/api/kpis/route.ts"), "utf8");
  assert.match(kpis, /max_inv_date/);
  assert.match(kpis, /pickAsOfStamp/);
});

test("cached 360 as-of line shows the original cachedAt clock, never now or fetchedAt", function () {
  const cachedAt = "2026-10-18T19:32:00.000Z";
  const now = "2026-10-18T23:00:00.000Z";
  const fetchedAt = "2026-10-18T23:00:00.000Z";
  const cachedLabel = formatLocalDateTime(cachedAt, "—", "America/New_York");
  const nowLabel = formatLocalDateTime(now, "—", "America/New_York");
  assert.equal(cachedLabel, "Oct 18, 2026, 3:32 PM");
  assert.notEqual(cachedLabel, nowLabel);
  assert.notEqual(cachedLabel, formatLocalDateTime(fetchedAt, "—", "America/New_York"));

  const dash = readFileSync(join(process.cwd(), "app/components/DashLoadStates.tsx"), "utf8");
  const shell = readFileSync(join(process.cwd(), "app/components/mikes360/shell.tsx"), "utf8");
  const customer = readFileSync(join(process.cwd(), "app/mikes-360/customer/page.tsx"), "utf8");
  const salesman = readFileSync(join(process.cwd(), "app/mikes-360/salesman/page.tsx"), "utf8");
  assert.match(dash, /cached <LocalTimestamp value=\{cachedAt\} \/>/);
  assert.match(dash, /if \(refreshing\) bits\.push\(<span key="refresh">refreshing<\/span>\)/);
  assert.doesNotMatch(dash, /cached brief/);
  assert.doesNotMatch(dash, /formatRelativeTime/);
  assert.match(shell, /calculatedAt=\{fromCache \? null : fetchedAt\}/);
  assert.match(shell, /cachedAt=\{fromCache \? cachedAt : null\}/);
  assert.match(customer, /<Mikes360Trust[\s\S]*cachedAt=\{cachedAt\}[\s\S]*fromCache=\{fromCache\}/);
  assert.match(salesman, /<Mikes360Trust[\s\S]*cachedAt=\{cachedAt\}[\s\S]*fromCache=\{fromCache\}/);
});

test("mikes360LoadMode reads core and slices flags", function () {
  assert.equal(mikes360LoadMode(new URLSearchParams("skipNarrative=1")), "full");
  assert.equal(mikes360LoadMode(new URLSearchParams("core=1")), "core");
  assert.equal(mikes360LoadMode(new URLSearchParams("slices=1")), "slices");
});

test("errorFrom360Payload surfaces top-level error and empty-chooser errors[]", function () {
  assert.equal(errorFrom360Payload({ error: "Customer list failed" }), "Customer list failed");
  assert.equal(errorFrom360Payload({ customers: [], identity: null, errors: ["sql boom"] }), "sql boom");
  assert.equal(errorFrom360Payload({ customers: [{ cust: "1" }], errors: ["ignored"] }), null);
  assert.equal(errorFrom360Payload({ identity: { name: "Acme" }, errors: ["AR failed"] }), null);
  assert.equal(errorFrom360Payload({ partial: "core", errors: ["slice"] }), null);
  assert.equal(errorFrom360Payload({ error: "Product core failed", identity: { product: "A" } }), "Product core failed");
});

function quotePanel(count: number, kpis?: { openQuotes: number; openQuoted: number }) {
  const recent = [];
  for (let i = 0; i < count; i++) recent.push({ quoteNum: "Q0700" + String(40 + i) });
  return {
    ok: true,
    error: "",
    data: {
      kpis: kpis || { openQuotes: 12, openQuoted: 60000 },
      recent: recent,
      matching: count,
      truncated: false,
    },
  };
}

test("merge360 slices cannot replace the sales growth bundle", function () {
  const prev = {
    partial: "core",
    sales: { ytd: 1769, lytd: 1000, growthPct: 76.9 },
    mikeBrief: { headline: "76.9% ahead" },
    ar: { data: { kpis: { balance: 1 } } },
  };
  const merged = merge360(prev, {
    partial: "slices",
    sales: { ytd: 1765, lytd: 1000, growthPct: 76.5 },
    mikeBrief: { headline: "76.5% ahead" },
    ar: { data: { kpis: { balance: 9 } } },
  });
  assert.equal(merged.sales.growthPct, 76.9);
  assert.equal(merged.mikeBrief.headline, "76.9% ahead");
  assert.equal(merged.ar.data.kpis.balance, 9);
  assert.equal(merged.partial, "full");
});

test("merge360 slices replace an 8-row cached quotes table with all 12 open quotes", function () {
  const cached = {
    identity: { cust: "0007287" },
    quotes: quotePanel(8),
    sources: [{ label: "Open Quotes", href: "/open-order-dash/quotes" }],
  };
  const slices = {
    partial: "slices",
    quotes: quotePanel(12),
  };
  const merged = merge360(cached, slices);
  assert.equal(merged.quotes.data.recent.length, 12);
  assert.equal(merged.quotes.data.recent[11].quoteNum, "Q070051");
  assert.equal(merged.partial, "full");
});

test("merge360 core keeps settled purchasing and AP until slices replace them", function () {
  const cached = {
    identity: { vendor: "EATON" },
    purchasing: { ok: true, data: { kpis: { openValue: 3300000, openCount: 12 } }, pending: false },
    ap: { ok: true, data: { kpis: { balance: 1040000, invoices: 40 } }, pending: false },
  };
  const core = {
    partial: "core",
    identity: { vendor: "EATON" },
    purchasing: { ok: true, error: "", data: null, pending: true },
    ap: { ok: true, error: "", data: null, pending: true },
  };
  const merged = merge360(cached, core);
  assert.equal(merged.purchasing.data.kpis.openValue, 3300000);
  assert.equal(merged.ap.data.kpis.invoices, 40);
  assert.equal(merged.purchasing.pending, false);
});

test("merge360 core does not wipe a longer quotes table before slices arrive", function () {
  const cached = {
    identity: { cust: "0007287", name: "Centrifugal" },
    quotes: quotePanel(12),
    sources: [{ label: "Quotes", href: "/open-order-dash/quotes" }],
  };
  const core = {
    partial: "core",
    identity: { cust: "0007287", name: "Centrifugal" },
    quotes: quotePanel(0, { openQuotes: 0, openQuoted: 0 }),
    sources: [{ label: "Quotes", href: "/open-order-dash/quotes" }],
  };
  const merged = merge360(cached, core);
  assert.equal(merged.quotes.data.recent.length, 12);
  assert.equal(merged.identity.name, "Centrifugal");
});

const OLD_CACHE_AT = "2026-10-18T08:00:00.000Z";
const NOW = "2026-10-18T19:00:00.000Z";

function cachedTrust() {
  return { fromCache: true, cachedAt: OLD_CACHE_AT, fetchedAt: null, error: null };
}

function cached360() {
  return {
    identity: { cust: "0007287", name: "Centrifugal" },
    quotes: quotePanel(12),
    sources: [{ label: "Quotes", href: "/open-order-dash/quotes" }],
  };
}

test("core-only keeps the cached badge and original timestamp and does not write", function () {
  const core = {
    partial: "core",
    identity: { cust: "0007287", name: "Centrifugal" },
    quotes: quotePanel(0, { openQuotes: 0, openQuoted: 0 }),
    sources: [{ label: "Quotes", href: "/open-order-dash/quotes" }],
  };
  const result = apply360Fetch(cached360(), core, cachedTrust(), NOW);
  assert.equal(result.fromCache, true);
  assert.equal(result.cachedAt, OLD_CACHE_AT);
  assert.equal(result.fetchedAt, null);
  assert.equal(result.writeCache, false);
  assert.equal(result.error, null);
  assert.equal(result.data.quotes.data.recent.length, 12);
  const src = readFileSync(join(process.cwd(), "app/lib/mikes360/use360Load.ts"), "utf8");
  assert.match(src, /if \(result\.writeCache && latest\)/);
  assert.match(src, /writeListCache\(MIKES_360_CACHE_KIND, url, latest, demoOn\)/);
  assert.doesNotMatch(
    src,
    /setFetchedAt\(new Date\(\)\.toISOString\(\)\);\s*if \(latest && !errorFrom360Payload\(latest\)/
  );
});

test("core then slices clears the cached badge and writes with the new timestamp", function () {
  const core = apply360Fetch(
    cached360(),
    {
      partial: "core",
      identity: { cust: "0007287", name: "Centrifugal" },
      quotes: quotePanel(0, { openQuotes: 0, openQuoted: 0 }),
    },
    cachedTrust(),
    NOW
  );
  const slices = apply360Fetch(
    core.data,
    { partial: "slices", quotes: quotePanel(12) },
    {
      fromCache: core.fromCache,
      cachedAt: core.cachedAt,
      fetchedAt: core.fetchedAt,
      error: core.error,
    },
    NOW
  );
  assert.equal(core.writeCache, false);
  assert.equal(core.fromCache, true);
  assert.equal(slices.writeCache, true);
  assert.equal(slices.fromCache, false);
  assert.equal(slices.fetchedAt, NOW);
  assert.equal(slices.cachedAt, OLD_CACHE_AT);
  assert.equal(slices.error, null);
  assert.equal(slices.data.quotes.data.recent.length, 12);
  assert.equal(slices.data.partial, "full");
});

test("core then slices-failure keeps the cached badge and original timestamp", function () {
  const core = apply360Fetch(
    cached360(),
    {
      partial: "core",
      identity: { cust: "0007287", name: "Centrifugal" },
      quotes: quotePanel(0, { openQuotes: 0, openQuoted: 0 }),
    },
    cachedTrust(),
    NOW
  );
  const failed = apply360Fetch(
    core.data,
    { error: "Quote drilldown failed" },
    {
      fromCache: core.fromCache,
      cachedAt: core.cachedAt,
      fetchedAt: core.fetchedAt,
      error: core.error,
    },
    NOW
  );
  assert.equal(failed.fromCache, true);
  assert.equal(failed.cachedAt, OLD_CACHE_AT);
  assert.equal(failed.fetchedAt, null);
  assert.equal(failed.writeCache, false);
  assert.equal(failed.error, "Quote drilldown failed");
  assert.equal(failed.data.quotes.data.recent.length, 12);

  const thrown = fail360Fetch(
    { fromCache: core.fromCache, cachedAt: core.cachedAt, fetchedAt: core.fetchedAt, error: core.error },
    new Error("Failed to fetch data")
  );
  assert.equal(thrown.fromCache, true);
  assert.equal(thrown.cachedAt, OLD_CACHE_AT);
  assert.equal(thrown.fetchedAt, null);
  assert.equal(thrown.error, "Something went wrong. Please try again.");

  const customer = readFileSync(join(process.cwd(), "app/mikes-360/customer/page.tsx"), "utf8");
  const salesman = readFileSync(join(process.cwd(), "app/mikes-360/salesman/page.tsx"), "utf8");
  assert.match(customer, /\{error \? <Mikes360Error title="Customer 360" error=\{error\} \/> : null\}/);
  assert.match(salesman, /\{error \? <Mikes360Error title="Salesman 360" error=\{error\} \/> : null\}/);
  assert.doesNotMatch(customer, /error && !identity \? <Mikes360Error/);
  assert.doesNotMatch(salesman, /error && !data \? <Mikes360Error/);
});
