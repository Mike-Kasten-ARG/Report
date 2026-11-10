import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { customerLetterGrade } from "./customerBrief";
import {
  SCORECARD_RETRY_LABEL,
  presentCustomerSales,
  presentCustomerScorecard,
  salesLoadFromPayload,
  scorecardLoadFromPayload,
} from "./scorecardLoadState";

test("loading and error never present Unscored or $0; genuine unscored still does", function () {
  const loading = presentCustomerScorecard({ status: "loading", score: null });
  assert.equal(loading.showUnscored, false);
  assert.equal(loading.status, "loading");
  assert.equal(/unscored/i.test(loading.label), false);
  assert.notEqual(loading.label, customerLetterGrade(null).label);

  const failed = presentCustomerScorecard({ status: "error", score: null, error: "canceling statement due to statement timeout" });
  assert.equal(failed.showUnscored, false);
  assert.equal(failed.status, "error");
  assert.equal(failed.label, SCORECARD_RETRY_LABEL);
  assert.equal(/unscored/i.test(failed.label), false);
  assert.equal(failed.score, null);

  const genuine = presentCustomerScorecard({ status: "ready", score: null });
  assert.equal(genuine.status, "unscored");
  assert.equal(genuine.showUnscored, true);
  assert.equal(genuine.label, "Unscored vs peers");
  assert.equal(genuine.letter, "—");

  const scored = presentCustomerScorecard({ status: "ready", score: 82.4 });
  assert.equal(scored.status, "scored");
  assert.equal(scored.showUnscored, false);
  assert.equal(scored.letter, "B+");

  const salesLoading = presentCustomerSales({ status: "loading", ytd: 0, lytd: 0 });
  assert.equal(salesLoading.showZero, false);
  assert.equal(salesLoading.ytd, null);

  const salesError = presentCustomerSales({ status: "error", ytd: 0, lytd: 0 });
  assert.equal(salesError.showZero, false);
  assert.equal(salesError.ytd, null);

  const salesReady = presentCustomerSales({ status: "ready", ytd: 0, lytd: 100 });
  assert.equal(salesReady.showZero, true);
  assert.equal(salesReady.ytd, 0);
});

test("payload helpers treat missing 360 body as loading, not unscored", function () {
  assert.equal(scorecardLoadFromPayload(null), "loading");
  assert.equal(scorecardLoadFromPayload({}), "loading");
  assert.equal(scorecardLoadFromPayload({ scorecardLoad: "error" }), "error");
  assert.equal(scorecardLoadFromPayload({ scorecard: { selected: { score: 70 } } }), "ready");
  assert.equal(salesLoadFromPayload(null), "loading");
  assert.equal(salesLoadFromPayload({ salesLoad: "error" }), "error");
});

test("Customer 360 page does not paint Unscored or $0 on empty cold-load data", function () {
  const page = readFileSync(join(process.cwd(), "app/mikes-360/customer/page.tsx"), "utf8");
  const load = readFileSync(join(process.cwd(), "app/lib/mikes360/use360Load.ts"), "utf8");
  const core = readFileSync(join(process.cwd(), "app/lib/mikes360/customer360.ts"), "utf8");
  assert.match(page, /presentCustomerScorecard/);
  assert.match(page, /Mikes360Retry/);
  assert.match(page, /Couldn't load — Retry|Couldn&apos;t load/);
  assert.doesNotMatch(page, /\(data && data\.identity\) \|\| \(customer \? \{ cust: customer/);
  assert.match(load, /if \(!prev\) return null/);
  assert.doesNotMatch(load, /entitySelectedOn360Url\(url\) \? \{\} : prev/);
  assert.match(core, /scorecardLoad/);
  assert.match(core, /salesLoad/);
  assert.match(page, /enabled=\{!loading && !fromCache\}/);
});
