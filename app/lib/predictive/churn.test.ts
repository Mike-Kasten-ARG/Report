import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  CHURN_EMERGING_ACTION,
  CHURN_MIN_ABSOLUTE_BASELINE,
  CHURN_TENANT_REVENUE_SHARE,
  CHURN_WINBACK_ACTION,
  classifyChurnAccount,
  churnHighlightCopy,
  churnMateriality,
  churnScore,
  rankChurnAccounts,
} from "./churn";

const PROD_DORMANT_TINY = {
  cust: "592-tiny",
  name: "Dormant Tiny",
  daysSinceLast: 592,
  prior90Sales: 0,
  last90Sales: 0,
  ytd: 0,
  lytd: 45,
};

const MATERIAL_SHARP_DROP = {
  cust: "acme",
  name: "Acme Electric",
  daysSinceLast: 70,
  prior90Sales: 80000,
  last90Sales: 4000,
  ytd: 12000,
  lytd: 180000,
};

const SMALLER_EMERGING = {
  cust: "beta",
  name: "Beta Supply",
  daysSinceLast: 80,
  prior90Sales: 20000,
  last90Sales: 0,
  ytd: 0,
  lytd: 25000,
};

const MATERIAL_WINBACK = {
  cust: "old",
  name: "Old Giant",
  daysSinceLast: 400,
  prior90Sales: 0,
  last90Sales: 0,
  ytd: 0,
  lytd: 90000,
};

const SCOPED_BOOK = {
  tenantLytd: 5_000_000,
  tenantPrior90: 1_200_000,
};

test("dormant tiny prod example is excluded from the emerging-churn headline", function () {
  const classified = classifyChurnAccount(PROD_DORMANT_TINY, SCOPED_BOOK);
  assert.equal(classified.bucket, "ignore");
  assert.equal(classified.score, 0);
  assert.ok(classified.baseline < classified.materiality);

  const ranked = rankChurnAccounts(
    [PROD_DORMANT_TINY, MATERIAL_SHARP_DROP, SMALLER_EMERGING, MATERIAL_WINBACK],
    SCOPED_BOOK
  );
  assert.equal(ranked.some(function (row) { return row.input.cust === "592-tiny"; }), false);
  assert.equal(ranked[0].bucket, "emerging");
  assert.equal(ranked[0].input.cust, "acme");
  assert.doesNotMatch(churnHighlightCopy(ranked[0], "Acme Electric").forecast, /592/);
});

test("material account with a sharp recent drop ranks first", function () {
  const ranked = rankChurnAccounts(
    [PROD_DORMANT_TINY, SMALLER_EMERGING, MATERIAL_SHARP_DROP, MATERIAL_WINBACK],
    SCOPED_BOOK
  );
  assert.ok(ranked.length >= 2);
  assert.equal(ranked[0].bucket, "emerging");
  assert.equal(ranked[0].input.name, "Acme Electric");
  assert.equal(ranked[1].bucket, "emerging");
  assert.equal(ranked[1].input.name, "Beta Supply");
  assert.ok(ranked[0].exposure > ranked[1].exposure);
  assert.ok(churnScore(MATERIAL_SHARP_DROP, SCOPED_BOOK) >= 75);
});

test("ordering is by exposure, with emerging ahead of win-back", function () {
  const ranked = rankChurnAccounts(
    [MATERIAL_WINBACK, SMALLER_EMERGING, MATERIAL_SHARP_DROP],
    SCOPED_BOOK
  );
  const names = ranked.map(function (row) {
    return row.input.name;
  });
  assert.deepEqual(names, ["Acme Electric", "Beta Supply", "Old Giant"]);
  assert.equal(ranked[0].exposure >= ranked[1].exposure, true);
  assert.equal(ranked[2].bucket, "winback");
  for (let i = 1; i < ranked.length; i++) {
    if (ranked[i].bucket === ranked[i - 1].bucket) {
      assert.ok(ranked[i - 1].exposure >= ranked[i].exposure);
    }
  }
});

test("salesman scoping is still applied: ranking never invents unscoped accounts", function () {
  const scopedOnly = rankChurnAccounts(
    [
      { ...PROD_DORMANT_TINY, name: "Scoped Tiny" },
      { ...MATERIAL_SHARP_DROP, name: "Scoped Acme" },
    ],
    SCOPED_BOOK
  );
  assert.equal(scopedOnly.length, 1);
  assert.equal(scopedOnly[0].input.name, "Scoped Acme");
  assert.equal(
    scopedOnly.some(function (row) {
      return row.input.name === "Unscoped Giant";
    }),
    false
  );

  const src = readFileSync(new URL("./sales.ts", import.meta.url), "utf8");
  const churnSqlStart = src.indexOf("export async function predictChurn");
  const churnSqlEnd = src.indexOf("export async function predictBuyGaps");
  const churnFn = src.slice(churnSqlStart, churnSqlEnd);
  assert.match(
    churnFn,
    /\$\{salesman\}::text IS NULL OR LOWER\(NULLIF\(TRIM\(h\.slsman\), ''\)\) IN \(SELECT LOWER\(TRIM\(x\)\) FROM unnest\(string_to_array\(\$\{salesman\}::text, ','\)\) AS x\)/
  );
  assert.match(churnFn, /ORDER BY GREATEST\(x\.prior90, x\.lytd\) DESC/);
  assert.doesNotMatch(churnFn, /ORDER BY GREATEST\(0, CURRENT_DATE - x\.last_invoice\) DESC, x\.lytd DESC/);
});

test("lost material accounts land in win-back with matching copy", function () {
  const classified = classifyChurnAccount(MATERIAL_WINBACK, SCOPED_BOOK);
  assert.equal(classified.bucket, "winback");
  const copy = churnHighlightCopy(classified, "Old Giant");
  assert.match(copy.title, /win-back/i);
  assert.match(copy.forecast, /win-back candidate/i);
  assert.equal(copy.action, CHURN_WINBACK_ACTION);
  assert.doesNotMatch(copy.action, /before the gap hardens/i);
  assert.doesNotMatch(copy.forecast, /before the gap hardens/i);
  assert.ok(classified.score < 55);
});

test("emerging copy still uses the call-now language", function () {
  const classified = classifyChurnAccount(MATERIAL_SHARP_DROP, SCOPED_BOOK);
  assert.equal(classified.bucket, "emerging");
  const copy = churnHighlightCopy(classified, "Acme Electric");
  assert.equal(copy.action, CHURN_EMERGING_ACTION);
  assert.match(copy.forecast, /emerging churn/i);
  assert.match(copy.action, /before the gap hardens/);
});

test("materiality is tenant-relative, not only a hard-coded dollar floor", function () {
  assert.equal(churnMateriality(null), CHURN_MIN_ABSOLUTE_BASELINE);
  assert.equal(churnMateriality({ tenantLytd: 100_000 }), CHURN_MIN_ABSOLUTE_BASELINE);
  assert.equal(
    churnMateriality({ tenantLytd: 20_000_000 }),
    20_000_000 * CHURN_TENANT_REVENUE_SHARE
  );

  const smallBook = { tenantLytd: 80_000 };
  const hugeBook = { tenantLytd: 20_000_000 };
  const mid = {
    cust: "mid",
    name: "Mid Account",
    daysSinceLast: 70,
    prior90Sales: 2500,
    last90Sales: 0,
    ytd: 0,
    lytd: 3000,
  };
  assert.equal(classifyChurnAccount(mid, smallBook).bucket, "emerging");
  assert.equal(classifyChurnAccount(mid, hugeBook).bucket, "ignore");
});
