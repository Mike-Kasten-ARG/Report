import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GL_COMBINED_ALIGNMENT_BANNER } from "./glTenantScope";

test("combined GL loads each membership tag and shows the alignment banner", function () {
  assert.equal(
    GL_COMBINED_ALIGNMENT_BANNER,
    "Combined GL is aligned to calendar period-end dates. Tenants may close on different fiscal calendars."
  );
  const helper = readFileSync("app/lib/glTenantScope.ts", "utf8");
  const overview = readFileSync("app/api/gl/overview/route.ts", "utf8");
  const ratios = readFileSync("app/api/gl/ratios/route.ts", "utf8");
  const cashFlow = readFileSync("app/api/gl/cash-flow/route.ts", "utf8");
  assert.match(helper, /loadGlPeriods\(year, yearSpan, tags\[i\]\)/);
  assert.doesNotMatch(helper, /loadGlPeriods\([^)]*null/);
  assert.match(overview + ratios, /loadGlPeriodsForScope/);
  assert.match(cashFlow, /resolveStatementPeriodForScope/);
  assert.match(overview + ratios + cashFlow, /alignmentBanner/);
});
