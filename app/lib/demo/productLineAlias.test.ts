/**
 * Demo product-line codes.
 * Old overlay left productLines[].id / .value / selectedProductLine as the
 * real Hermes brand (3M, ABB, AMAZON). These cases fail on that code.
 * LABEL is Coder 3 demoAlias('productLine', code); CODE is that word plus a
 * short demoHash suffix (VALE-3F9A) so aliases are unique and invertible.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { demoAlias } from "./aliases";
import { applyDemoOverlay, overlayProductLine, overlayProductLinePickerLabel } from "./overlay";
import {
  bindProductLineAliasMap,
  buildProductLineAliasMap,
  decodeProductLineList,
  decodeProductLineParam,
  isDemoProductLineAlias,
  overlayProductLineAlias,
  resetProductLineAliasMapForTests,
  resolveInformProductLine,
  standaloneProductLineAlias,
  DEMO_UNKNOWN_PRODUCT_LINE,
} from "./productLineAlias";
import { parseYearMonth } from "../parseYearMonth";

const BRANDS = ["3M", "ABB", "AMAZON", "CEMENTEX", "COPPERWELD", "22 System"];
const REAL_LINES = [
  "3M",
  "ABB",
  "AMAZON",
  "APELIO",
  "CEMENTEX",
  "COPPERWELD",
  "EATON",
  "EATON REBA",
  "HUBBELL",
  "LITTELFUSE",
  "MCAL",
  "SIEMENS",
  "22 System",
];

function productLineFixture(count: number): string[] {
  const out: string[] = REAL_LINES.slice();
  const seen: Record<string, true> = {};
  for (let i = 0; i < out.length; i++) seen[out[i]] = true;
  let n = 0;
  while (out.length < count) {
    const code = "LINE-" + String(n).padStart(3, "0");
    n += 1;
    if (seen[code]) continue;
    seen[code] = true;
    out.push(code);
  }
  return out;
}

afterEach(function () {
  resetProductLineAliasMapForTests();
});

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("product-line codes go through Coder 3 demoAlias; no local stand-in", function () {
  assert.equal(existsSync(join(process.cwd(), "app/lib/demo/aliases.ts")), true);
  const src = read("app/lib/demo/productLineAlias.ts");
  assert.match(src, /^import \{ demoAlias, demoHash, normalizeAliasKey \} from ["']\.\/aliases["']/m);
  assert.doesNotMatch(src, /function demoAlias\(/);
  assert.doesNotMatch(src, /from ["']\.\.\/db["']/);
  assert.doesNotMatch(src, /from ["']\.\/session["']/);
  const overlay = read("app/lib/demo/overlay.ts");
  assert.match(overlay, /import \{ isDemoProductLineAlias, overlayProductLineAlias, overlayProductLinePickerLabel \} from ["']\.\/productLineAlias["']/);
  assert.doesNotMatch(overlay, /function overlayProductLineAlias/);
  const alias = overlayProductLineAlias("3M");
  const word = demoAlias("productLine", "3M");
  assert.equal(word, overlayProductLine("3M"));
  assert.equal(alias.split("-")[0], word);
  assert.match(alias, /^[A-Z]+-[0-9A-F]{4,}$/);
  assert.notEqual(alias, word);
  assert.equal(standaloneProductLineAlias("3M"), alias);
  assert.equal(overlayProductLine(alias), word);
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
  assert.equal(payload.productLines[0].name, overlayProductLinePickerLabel("3M"));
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
    const decoded = resolveInformProductLine(alias, BRANDS);
    assert.ok(BRANDS.indexOf(decoded) >= 0, decoded);
    assert.equal(overlayProductLineAlias(decoded), alias);
    assert.equal(decodeProductLineParam(alias, BRANDS), decoded);
  }
  resetProductLineAliasMapForTests();
  assert.equal(resolveInformProductLine(overlayProductLineAlias("3M"), ["3M", "PIPE"]), "3M");
  assert.deepEqual(decodeProductLineList(["", "all", overlayProductLineAlias("3M")], ["3M"]), ["all", "3M"]);
  assert.equal(resolveInformProductLine("3M", ["3M", "PIPE"]), DEMO_UNKNOWN_PRODUCT_LINE);
  assert.equal(decodeProductLineParam("3M", ["3M"]), DEMO_UNKNOWN_PRODUCT_LINE);
});

test("250+ real product-line codes map to distinct aliases and invert 1:1", function () {
  const fixture = productLineFixture(250);
  assert.ok(fixture.length >= 250);
  const map = buildProductLineAliasMap(fixture);
  bindProductLineAliasMap(map);
  const aliases: string[] = [];
  const seen: Record<string, string> = {};
  for (let i = 0; i < fixture.length; i++) {
    const real = fixture[i];
    const alias = overlayProductLineAlias(real);
    assert.ok(isDemoProductLineAlias(alias), alias);
    assert.equal(alias.split("-")[0], overlayProductLine(real));
    assert.match(alias, /^[A-Z]+-[0-9A-F]{4,}$/);
    assert.equal(seen[alias], undefined, "collision " + alias + " " + seen[alias] + " vs " + real);
    seen[alias] = real;
    aliases.push(alias);
    assert.equal(resolveInformProductLine(alias, fixture), real);
    assert.equal(decodeProductLineParam(alias, fixture), real);
    assert.equal(overlayProductLineAlias(alias), alias);
  }
  assert.equal(aliases.length, fixture.length);
  const reversed = buildProductLineAliasMap(fixture.slice().reverse());
  for (let i = 0; i < fixture.length; i++) {
    const real = fixture[i];
    const alias = overlayProductLineAlias(real);
    assert.equal(reversed[alias], real);
    assert.equal(reversed[alias.toLowerCase()], real);
  }
});

test("selecting an alias returns only that line's data", function () {
  const fixture = productLineFixture(250);
  bindProductLineAliasMap(buildProductLineAliasMap(fixture));
  for (let i = 0; i < fixture.length; i++) {
    const real = fixture[i];
    const alias = overlayProductLineAlias(real);
    const payload = applyDemoOverlay({
      selectedProductLine: real,
      rows: [{ prodLine: real, qty: i + 1, ext: (i + 1) * 10 }],
    });
    assert.equal(payload.selectedProductLine, alias);
    assert.equal(payload.rows[0].prodLine, alias);
    assert.equal(payload.rows[0].qty, i + 1);
    assert.equal(resolveInformProductLine(payload.selectedProductLine, fixture), real);
    assert.equal(decodeProductLineParam(payload.selectedProductLine, fixture), real);
    for (let j = 0; j < fixture.length; j++) {
      if (j === i) continue;
      assert.notEqual(payload.selectedProductLine, overlayProductLineAlias(fixture[j]));
    }
  }
});

test("collision-extended suffixes stay stable and still invert", function () {
  const byBase: Record<string, string> = {};
  let pair: string[] | null = null;
  for (let i = 0; i < 8000 && !pair; i++) {
    const real = "LINE-" + String(i);
    const base = standaloneProductLineAlias(real);
    if (byBase[base]) pair = [byBase[base], real].sort();
    else byBase[base] = real;
  }
  assert.ok(pair, "expected a hash suffix collision in 8000 synthetic codes");
  const others = productLineFixture(250);
  const fixture = others.concat(pair);
  const map = buildProductLineAliasMap(fixture);
  bindProductLineAliasMap(map);
  const first = overlayProductLineAlias(pair[0]);
  const second = overlayProductLineAlias(pair[1]);
  assert.notEqual(first, second);
  assert.equal(first, standaloneProductLineAlias(pair[0]));
  assert.ok(second.length > standaloneProductLineAlias(pair[1]).length);
  assert.match(second, /^[A-Z]+-[0-9A-F]{8,}$/);
  assert.equal(resolveInformProductLine(first, fixture), pair[0]);
  assert.equal(resolveInformProductLine(second, fixture), pair[1]);
  const again = buildProductLineAliasMap(fixture.slice().reverse());
  assert.equal(again[first], pair[0]);
  assert.equal(again[second], pair[1]);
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

test("inbound aliases decode from candidates, not a React.cache side channel", function () {
  const alias3m = overlayProductLineAlias("3M");
  const aliasAbb = overlayProductLineAlias("ABB");
  const raw = parseYearMonth(
    new Request("http://local.test/api/kpis?productLine=" + alias3m + "," + aliasAbb + "&priceGroup=" + alias3m)
  );
  assert.equal(raw.productLine, alias3m + "," + aliasAbb);
  const decoded = decodeProductLineParam(String(raw.productLine), ["3M", "ABB"]);
  const parts = decoded.split(",");
  assert.deepEqual(parts.slice().sort(), ["3M", "ABB"]);
  assert.equal(decodeProductLineParam(String(raw.priceGroup), ["3M", "ABB"]), "3M");
  assert.equal(decodeProductLineParam("3M", ["3M", "ABB"]), DEMO_UNKNOWN_PRODUCT_LINE);
});

test("product-line invert is wired through resolveDemoProductLineFilter, not React.cache", function () {
  const lineRoute = read("app/api/mikes-360/product-line/route.ts");
  const productRoute = read("app/api/mikes-360/product/route.ts");
  const parse = read("app/lib/parseYearMonth.ts");
  const session = read("app/lib/auth/sessionTenant.ts");
  const products = read("app/api/products/route.ts");
  const identity = read("app/lib/demo/resolveIdentityFilter.ts");
  const alias = read("app/lib/demo/productLineAlias.ts");
  assert.match(lineRoute, /resolveDemoProductLineFilter/);
  assert.match(productRoute, /resolveDemoProductLineFilter/);
  assert.match(products, /parseYearMonthForApi/);
  assert.doesNotMatch(parse, /decodeProductLineList/);
  assert.doesNotMatch(session, /bindDemoProductLineRequest/);
  assert.doesNotMatch(session, /productLineAliasBind/);
  assert.doesNotMatch(alias, /React\.cache/);
  assert.doesNotMatch(alias, /from ["']react["']/);
  assert.match(identity, /loadProductLineCandidates/);
  assert.match(identity, /resolveDemoProductLineFilter/);
  assert.match(identity, /parseYearMonthForApi/);
  assert.match(identity, /candidateCache/);
  assert.match(identity, /nte_invoice_d/);
  assert.match(identity, /PROD\.LINE/);
});
