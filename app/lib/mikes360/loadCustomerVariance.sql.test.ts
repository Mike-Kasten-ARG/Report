import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

test("variance SQL filters headers by customer before joining lines; raises statement_timeout; no NTE DDL", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/mikes360/loadCustomerVariance.ts"), "utf8");
  assert.match(src, /sql\.transaction\(\[/);
  assert.match(src, /SET LOCAL statement_timeout = '55s'/);
  assert.doesNotMatch(src, /WITH timeout AS/);
  assert.doesNotMatch(src, /set_config\('statement_timeout'/);
  assert.match(src, /headers AS/);
  assert.match(src, /FROM public\.nte_invoice_h h/);
  assert.match(src, /FROM headers h/);
  assert.match(src, /INNER JOIN public\.nte_invoice_d d/);
  assert.match(src, /export const VARIANCE_STATEMENT_TIMEOUT = "55s"/);
  const headerAt = src.indexOf("FROM public.nte_invoice_h h");
  const lineJoinAt = src.indexOf('INNER JOIN public.nte_invoice_d d');
  assert.ok(headerAt >= 0 && lineJoinAt > headerAt, "header scan must come before the line join");
  assert.doesNotMatch(src, /ALTER\s+TABLE/i);
  assert.doesNotMatch(src, /CREATE\s+INDEX/i);
  assert.match(src, /nte_invoice_h_tenant_inv_date_idx/);
  assert.match(src, /failClosed/);

  const route = readFileSync(join(process.cwd(), "app/api/customer-scorecard/route.ts"), "utf8");
  assert.match(route, /customerScorecardPeerCacheKey/);
  assert.match(route, /runtimeCacheGet/);
  assert.match(route, /runtimeCacheSet/);

  const customer360 = readFileSync(join(process.cwd(), "app/lib/mikes360/customer360.ts"), "utf8");
  assert.match(customer360, /scorecardLoad/);
  const coreAwait = customer360.indexOf("if (mode === \"core\")");
  const scorecardCall = customer360.indexOf("scorecard = await scorecardCall()");
  const sliceCalls = customer360.indexOf("[ar, orders, quotes");
  assert.ok(scorecardCall > coreAwait, "core waits on the scorecard before slices");
  assert.ok(customer360.indexOf("Promise.all([scorecardCall(), sliceCalls()]") >= 0);
  void sliceCalls;
});
