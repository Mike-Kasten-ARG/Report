import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mikes360LoadMode } from "./assemble";
import { entitySelectedOn360Url, errorFrom360Payload, progressive360Urls, withSkipNarrative } from "./use360Load";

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
