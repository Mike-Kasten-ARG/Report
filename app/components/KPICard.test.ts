import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("KPI values keep main dark sizes; clamp is light-only except fitValue", function () {
  const src = readFileSync(join(process.cwd(), "app/components/KPICard.tsx"), "utf8");
  const brief = readFileSync(join(process.cwd(), "app/executive-overview/page.tsx"), "utf8");
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  assert.match(src, /tabular-nums/);
  assert.match(src, /whitespace-nowrap/);
  assert.match(src, /overflow-hidden/);
  assert.match(src, /text-2xl sm:text-3xl/);
  assert.match(src, /text-xl sm:text-2xl/);
  assert.match(src, /kpi-card-value/);
  assert.match(src, /fitValue/);
  assert.match(src, /valuePending/);
  assert.match(src, /valueError/);
  assert.match(src, /KpiSkelBar/);
  assert.match(src, /text-alert-critical/);
  assert.match(src, /text-green-400/);
  assert.doesNotMatch(src, /text-\[clamp\(/);
  assert.match(brief, /title="YTD"[\s\S]*fitValue/);
  assert.match(css, /html\[data-theme="light"\] \.kpi-card-value\.text-2xl:not\(\.kpi-card-value-fit\)/);
  assert.match(css, /html\[data-theme="light"\] \.kpi-card-value\.text-xl:not\(\.kpi-card-value-fit\)/);
  assert.match(css, /html \.kpi-card-value-fit/);
});
