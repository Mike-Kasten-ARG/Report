import assert from "node:assert/strict";
import { test } from "node:test";
import { applyAskSalesFinalAnswer } from "./salesAnswer";
import { isAskFillBackorderQuestion, renderAskFillBackorder } from "./opsAnswer";

test("fill rate question is recognized", function () {
  assert.equal(isAskFillBackorderQuestion("What is fill rate and the backorder picture?"), true);
  assert.equal(isAskFillBackorderQuestion("What did we sell YTD?"), false);
});

test("fill rate answer uses dashboard rates and names a missing backorder slice", function () {
  const text = renderAskFillBackorder([
    { kpis: { fillRate: 0.562, backorderRate: 0.019 } },
  ]);
  assert.match(text, /Fill rate is 56\.2%/);
  assert.match(text, /Backorder rate is 1\.9%/);
  assert.match(text, /Open backorder dollars and age were not returned/);
  assert.doesNotMatch(text, /I do not have a complete answer/);
});

test("fill rate answer keeps open backorder dollars when that tool returned them", function () {
  const text = renderAskFillBackorder([
    { kpis: { fillRate: 0.562, backorderRate: 0.019 } },
    { totals: { openAmt: 125000, lines: 14, orderAge: 18.2 } },
  ]);
  assert.match(text, /\$125K/);
  assert.match(text, /14 open backorder lines/);
  assert.match(text, /18 days/);
});

test("the sales-answer guard does not replace a fill-rate answer", function () {
  const answer = applyAskSalesFinalAnswer(
    "What is fill rate and the backorder picture?",
    "I do not have a complete answer from the dashboards.",
    null,
    [{ kpis: { fillRate: 0.562, backorderRate: 0.019 } }]
  );
  assert.match(answer, /56\.2%/);
  assert.match(answer, /1\.9%/);
  assert.doesNotMatch(answer, /I do not have a complete answer/);
});
