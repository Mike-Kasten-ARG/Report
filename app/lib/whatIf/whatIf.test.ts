import test from "node:test";
import assert from "node:assert/strict";
import { applyWhatIf, scaleGp, scaleMoney, sliceFromBook } from "./apply";
import {
  describeWhatIf,
  encodeWhatIf,
  parseWhatIfParam,
  parseWhatIfQuestion,
  whatIfWindowLabel,
} from "./scenario";
import { suggestAskTools } from "../askEval";

test("five extra points of gross profit, with cost held, raises merchandise sales", function () {
  const scenario = parseWhatIfQuestion("What if my GP was 5 points higher, how would it impact sales?");
  assert.ok(scenario);
  assert.equal(scenario.kind, "gp-points");
  assert.equal(scenario.amount, 5);
  assert.equal(scenario.hold, "cost");
  assert.equal(encodeWhatIf(scenario), "gp-points:5:cost");
  assert.deepEqual(parseWhatIfParam(encodeWhatIf(scenario)), scenario);

  const next = applyWhatIf(1000000, 280000, scenario);
  assert.equal(next.cost, 720000);
  assert.equal(next.sales, 1074626.87);
  assert.equal(next.gp, 354626.87);
  assert.equal(next.gpPct, 33);

  const told = describeWhatIf({
    scenario: scenario,
    windowLabel: whatIfWindowLabel(2026, 3),
    window: sliceFromBook(1000000, 280000, scenario),
    ytd: sliceFromBook(1000000, 280000, scenario),
  });
  assert.match(told.sentence, /March 2026/);
  assert.match(told.sentence, /\$1,074,627/);
  assert.match(told.sentence, /instead of \$1,000,000/);
  assert.match(told.sentence, /product cost stayed the same/);
});

test("holding sales still answers a gross-profit question without moving merchandise dollars", function () {
  const scenario = parseWhatIfQuestion("What if GP was 5 points higher and sales stayed the same?");
  assert.ok(scenario);
  assert.equal(scenario.hold, "sales");
  const next = applyWhatIf(1000000, 280000, scenario);
  assert.equal(next.sales, 1000000);
  assert.equal(next.gp, 330000);
  assert.equal(next.gpPct, 33);
});

test("plain questions for price, cost, volume, sales, and a target margin", function () {
  const price = parseWhatIfQuestion("What if prices were 3% higher?");
  assert.deepEqual(price, { kind: "price-pct", amount: 3, hold: "cost" });
  const priced = applyWhatIf(1000, 200, price!);
  assert.equal(priced.sales, 1030);
  assert.equal(priced.gp, 230);

  const cost = parseWhatIfQuestion("What if costs dropped 2%?");
  assert.equal(cost && cost.kind, "cost-pct");
  assert.equal(cost && cost.amount, -2);
  const cheaper = applyWhatIf(1000, 200, cost!);
  assert.equal(cheaper.sales, 1000);
  assert.equal(cheaper.gp, 216);

  const volume = parseWhatIfQuestion("What if units were 8% higher?");
  assert.equal(volume && volume.kind, "volume-pct");
  const more = applyWhatIf(1000, 200, volume!);
  assert.equal(more.sales, 1080);
  assert.equal(more.gp, 216);
  assert.equal(more.gpPct, 20);

  const sales = parseWhatIfQuestion("What if sales were 10% higher and margin stayed the same?");
  assert.equal(sales && sales.kind, "sales-pct");
  assert.equal(sales && sales.amount, 10);

  const target = parseWhatIfQuestion("What if gross profit was 40%?");
  assert.equal(target && target.kind, "gp-target");
  assert.equal(target && target.amount, 40);
  assert.equal(applyWhatIf(1000, 200, target!).gpPct, 40);
});

test("a what-if scale keeps a breakdown in proportion with the book", function () {
  const scenario = parseWhatIfQuestion("What if my GP was 5 points higher?")!;
  const book = sliceFromBook(1000000, 280000, scenario);
  const east = scaleMoney(400000, book.salesFactor);
  const west = scaleMoney(600000, book.salesFactor);
  assert.equal(Math.round(east + west), Math.round(book.sales));
  const eastGp = scaleGp(400000, 80000, book);
  const westGp = scaleGp(600000, 200000, book);
  assert.equal(Math.round(eastGp + westGp), Math.round(book.gp));
});

test("Ask Mike routes what-if questions to the what-if tool and leaves actual GP alone", function () {
  assert.deepEqual(suggestAskTools("What if my GP was 5 points higher, how would it impact sales?"), ["run_what_if"]);
  assert.deepEqual(suggestAskTools("What is YTD GP% on invoices?"), ["get_invoice_kpis"]);
});
