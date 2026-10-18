/**
 * Demo product-line codes.
 * Old overlay left productLines[].id / .value / selectedProductLine as the
 * real Hermes brand (3M, ABB, AMAZON). These cases fail on that code.
 * Forward alias is Coder 3 demoAlias('productLine', code).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { demoAlias } from "./aliases";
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

test("product-line codes go through Coder 3 demoAlias; no local stand-in", function () {
  assert.equal(existsSync(join(process.cwd(), "app/lib/demo/aliases.ts")), true);
  const src = read("app/lib/demo/productLineAlias.ts");
  assert.match(src, /import \{ demoAlias, normalizeAliasKey \} from ["']\.\/aliases["']/);
  assert.doesNotMatch(src, /function demoAlias\(/);
  assert.doesNotMatch(src, /from ["']\.\.\/db["']/);
  assert.doesNotMatch(src, /from ["']\.\/session["']/);
  const overlay = read("app/lib/demo/overlay.ts");
  assert.match(overlay, /import \{ overlayProductLineAlias \} from ["']\.\/productLineAlias["']/);
  assert.doesNotMatch(overlay, /function overlayProductLineAlias/);
  assert.equal(overlayProductLineAlias("3M"), demoAlias("productLine", "3M"));
  assert.equal(overlayProductLineAlias("3M"), overlayProductLine("3M"));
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
  assert.equal(payload.selectedProductLine, overlayProductLineAlias("3M"));
  assert.equal(payload.priceGroups[0].value, overlayProductLineAlias("AMAZON"));
  assert.equal(payload.rows[0].prodLine, overlayProductLineAlias("COPPERWELD"));
});

test("aliasing back round-trips to a real warehouse code with the same alias", function () {
  bindProductLineAliasMap(buildProductLineAliasMap(BRANDS));
  for (let i = 0; i < BRANDS.length; i++) {
    const real = BRANDS[i];
    const alias = overlayProductLineAlias(real);
    assert.ok(isDemoProductLineAlias(alias), alias);
    assert.notEqual(alias, real);
    assert.equal(overlayProductLineAlias(alias), alias);
    const decoded = resolveInformProductLine(alias);
    assert.ok(BRANDS.indexOf(decoded) >= 0, decoded);
    assert.equal(overlayProductLineAlias(decoded), alias);
    assert.equal(decodeProductLineParam(alias), decoded);
  }
  resetProductLineAliasMapForTests();
  assert.equal(resolveInformProductLine(overlayProductLineAlias("3M"), ["3M", "PIPE"]), "3M");
  assert.deepEqual(decodeProductLineList(["", "all", overlayProductLineAlias("3M")], ["3M"]), ["all", "3M"]);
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
  assert.ok(after.productLine);
  const parts = String(after.productLine).split(",");
  for (let i = 0; i < parts.length; i++) {
    assert.ok(parts[i] === "3M" || parts[i] === "ABB", parts[i]);
    assert.equal(overlayProductLineAlias(parts[i]), parts[i] === "3M" ? alias3m : overlayProductLineAlias(parts[i]));
  }
  assert.ok(after.priceGroup === "3M" || after.priceGroup === "ABB");
});

test("product-line invert is wired through parseYearMonth, 360 routes, and resolveIdentityFilter", function () {
  const lineRoute = read("app/api/mikes-360/product-line/route.ts");
  const productRoute = read("app/api/mikes-360/product/route.ts");
  const parse = read("app/lib/parseYearMonth.ts");
  const session = read("app/lib/auth/sessionTenant.ts");
  const bind = read("app/lib/demo/productLineAliasBind.ts");
  const identity = read("app/lib/demo/resolveIdentityFilter.ts");
  assert.match(lineRoute, /decodeProductLineList/);
  assert.match(lineRoute, /decodeProductLineParam/);
  assert.match(productRoute, /decodeProductLineParam\(filterText\(searchParams\.get\("productLine"\)\)\)/);
  assert.match(parse, /decodeProductLineList\(dims\.productLines\)/);
  assert.match(session, /bindDemoProductLineRequest/);
  assert.match(session, /productLineAliasBind/);
  assert.match(session, /demoEnabledFromUser\(tenant\)/);
  assert.match(bind, /loadProductLineCandidates/);
  assert.match(identity, /loadProductLineCandidates/);
  assert.match(identity, /resolveDemoProductLineFilter/);
  assert.match(identity, /nte_invoice_d/);
  assert.match(identity, /PROD\.LINE/);
});
