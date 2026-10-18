/**
 * Demo product-line codes.
 * Old overlay left productLines[].id / .value / selectedProductLine as the
 * real Hermes brand (3M, ABB, AMAZON). These cases fail on that code.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { applyDemoOverlay, overlayProductLine } from "./overlay";
import {
  bindProductLineAliasMap,
  buildProductLineAliasMap,
  decodeProductLineList,
  decodeProductLineParam,
  isDemoProductLineAlias,
  overlayProductLineAlias,
  resetProductLineAliasMapForTests,
  resolveInformProductLine,
} from "./productLineAlias";
import { parseYearMonth } from "../parseYearMonth";

const BRANDS = ["3M", "ABB", "AMAZON", "CEMENTEX", "COPPERWELD", "22 System"];

afterEach(function () {
  resetProductLineAliasMapForTests();
});

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("local demoAlias stand-in lives here; aliases.ts is Coder 3's file", function () {
  assert.equal(existsSync(join(process.cwd(), "app/lib/demo/aliases.ts")), false);
  const src = read("app/lib/demo/productLineAlias.ts");
  assert.match(src, /function demoAlias\(kind: DemoAliasKind, key: string, opts\?: DemoAliasOpts\): string/);
  assert.match(src, /fnv1a/);
  assert.match(src, /normalizeAliasKey/);
  assert.doesNotMatch(src, /^import \{ demoAlias \}/m);
  assert.doesNotMatch(src, /from ["']\.\.\/db["']/);
  assert.doesNotMatch(src, /from ["']\.\/session["']/);
  const overlay = read("app/lib/demo/overlay.ts");
  assert.match(overlay, /import \{ overlayProductLineAlias \} from ["']\.\/productLineAlias["']/);
  assert.doesNotMatch(overlay, /function overlayProductLineAlias/);
  assert.doesNotMatch(overlay, /fnv1a/);
});

test("Demo product-line response contains no real brand codes — fails if values stay raw", function () {
  const payload = applyDemoOverlay({
    productLines: BRANDS.map(function (id) {
      return { id: id, name: id };
    }),
    priceGroups: [{ value: "AMAZON", label: "AMAZON" }],
    selectedProductLine: "3M",
    selectedProductLines: ["ABB", "CEMENTEX"],
    rows: [{ prodLine: "COPPERWELD", productLine: "22 System", qty: 2 }],
  });
  const json = JSON.stringify(payload);
  for (let i = 0; i < BRANDS.length; i++) {
    assert.equal(json.indexOf(BRANDS[i]), -1, "leaked " + BRANDS[i]);
  }
  assert.equal(payload.productLines[0].id, overlayProductLineAlias("3M"));
  assert.equal(payload.productLines[0].name, overlayProductLine("3M"));
  assert.notEqual(payload.productLines[0].id, payload.productLines[0].name);
  assert.equal(payload.selectedProductLine, overlayProductLineAlias("3M"));
  assert.equal(payload.priceGroups[0].value, overlayProductLineAlias("AMAZON"));
  assert.equal(payload.rows[0].prodLine, overlayProductLineAlias("COPPERWELD"));
});

test("aliasing back round-trips to the real warehouse code", function () {
  bindProductLineAliasMap(buildProductLineAliasMap(BRANDS));
  for (let i = 0; i < BRANDS.length; i++) {
    const real = BRANDS[i];
    const alias = overlayProductLineAlias(real);
    assert.ok(isDemoProductLineAlias(alias), alias);
    assert.notEqual(alias, real);
    assert.equal(overlayProductLineAlias(alias), alias);
    assert.equal(resolveInformProductLine(alias), real);
    assert.equal(decodeProductLineParam(alias), real);
  }
  assert.deepEqual(decodeProductLineList(["", "all", overlayProductLineAlias("3M")], BRANDS), ["all", "3M"]);
  assert.equal(decodeProductLineParam(overlayProductLineAlias("3M") + "," + overlayProductLineAlias("ABB")), "3M,ABB");
});

test("non-Demo parseYearMonth keeps real product-line codes", function () {
  resetProductLineAliasMapForTests();
  const parsed = parseYearMonth(
    new Request("http://local.test/api/filters?productLine=3M,ABB&priceGroup=AMAZON")
  );
  assert.deepEqual(parsed.productLines, ["3M", "ABB"]);
  assert.equal(parsed.productLine, "3M,ABB");
  assert.deepEqual(parsed.priceGroups, ["AMAZON"]);
  assert.equal(parsed.priceGroup, "AMAZON");
});

test("inbound aliases decode once the request map is bound", function () {
  const alias3m = overlayProductLineAlias("3M");
  const aliasAbb = overlayProductLineAlias("ABB");
  resetProductLineAliasMapForTests();
  const before = parseYearMonth(
    new Request("http://local.test/api/kpis?productLine=" + alias3m)
  );
  assert.equal(before.productLine, alias3m);

  bindProductLineAliasMap(buildProductLineAliasMap(["3M", "ABB"]));
  const after = parseYearMonth(
    new Request("http://local.test/api/kpis?productLine=" + alias3m + "," + aliasAbb + "&priceGroup=" + alias3m)
  );
  assert.equal(after.productLine, "3M,ABB");
  assert.equal(after.priceGroup, "3M");
});

test("product-line and product 360 routes invert inbound aliases", function () {
  const lineRoute = read("app/api/mikes-360/product-line/route.ts");
  const productRoute = read("app/api/mikes-360/product/route.ts");
  const parse = read("app/lib/parseYearMonth.ts");
  const session = read("app/lib/auth/sessionTenant.ts");
  const bind = read("app/lib/demo/productLineAliasBind.ts");
  assert.match(lineRoute, /decodeProductLineList/);
  assert.match(lineRoute, /decodeProductLineParam/);
  assert.match(productRoute, /decodeProductLineParam\(filterText\(searchParams\.get\("productLine"\)\)\)/);
  assert.match(parse, /decodeProductLineList\(dims\.productLines\)/);
  assert.match(session, /bindDemoProductLineRequest/);
  assert.match(session, /productLineAliasBind/);
  assert.match(session, /demoEnabledFromUser\(tenant\)/);
  assert.match(bind, /loadProductLineCandidates/);
  assert.match(bind, /nte_invoice_d/);
});
