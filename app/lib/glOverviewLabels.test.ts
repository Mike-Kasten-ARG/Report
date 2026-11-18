import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ASK_EVAL_CASES, GL_ASK_CHIP } from "./askEval";
import { GL_OVERVIEW_PRODUCT_SALES_YTD_LABEL, PL_NET_SALES_LABEL } from "./glCopy";
import { defaultPlLayout } from "./glStatement";

const ROOT = process.cwd();

function read(rel: string) {
  return readFileSync(join(ROOT, rel), "utf8");
}

test("GL Overview KPI is Product sales YTD; P&L keeps Net sales", function () {
  assert.equal(GL_OVERVIEW_PRODUCT_SALES_YTD_LABEL, "Product sales YTD");
  assert.equal(PL_NET_SALES_LABEL, "Net sales");
  assert.equal(GL_ASK_CHIP, "GL product sales YTD / quick ratio");

  const net = defaultPlLayout().lines.find(function (row) {
    return row.id === "net-sales";
  });
  assert.ok(net);
  assert.equal(net.label, "Net sales");
  assert.equal(net.label, PL_NET_SALES_LABEL);

  const overview = read("app/gl-dash/overview/page.tsx");
  const ratios = read("app/gl-dash/ratios/page.tsx");
  const pl = read("app/lib/glStatement.ts");
  const help = read("app/lib/help/bi/glDash.ts");
  const askFirst = read("app/lib/help/askMikeFirst.ts");
  const askTools = read("app/lib/askTools.ts");
  const askEval = read("app/lib/askEval.ts");

  assert.match(overview, /GL_OVERVIEW_PRODUCT_SALES_YTD_LABEL/);
  assert.doesNotMatch(overview, /title="Net Sales YTD"/);
  assert.doesNotMatch(overview, /Net Sales YTD/);

  assert.match(ratios, /GL_OVERVIEW_PRODUCT_SALES_YTD_LABEL/);
  assert.doesNotMatch(ratios, /Net sales YTD/);
  assert.doesNotMatch(ratios, /Net Sales YTD/);

  assert.match(pl, /subtotal\("net-sales", "Net sales"/);
  assert.doesNotMatch(pl, /Product sales YTD/);

  assert.match(help, /Product sales YTD/);
  assert.match(help, /Product sales YTD is product plus other sales on the GL Overview/);
  assert.match(help, /Net sales on the P&L is the statement definition that includes other income/);
  assert.doesNotMatch(help, /Net Sales YTD/);

  assert.match(askFirst, /product sales YTD/);
  assert.doesNotMatch(askFirst, /GL Dash — net sales/);

  assert.match(askTools, /GL as-of product sales YTD/);
  assert.match(askTools, /product sales YTD \/ GM% \/ quick ratio/);
  assert.doesNotMatch(askTools, /GL as-of net sales/);
  assert.doesNotMatch(askTools, /"net sales \/ GM% \/ quick ratio"/);

  assert.match(askEval, /product sales YTD/);
  assert.match(askEval, /product sales/);
  const glCase = ASK_EVAL_CASES.find(function (row) {
    return row.id === "gl-ratio";
  });
  assert.ok(glCase);
  assert.equal(glCase.chip, GL_ASK_CHIP);
  assert.equal(glCase.question, "What is GL product sales YTD and the quick ratio?");
});
