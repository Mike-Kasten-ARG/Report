import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { dashHref } from "./dashHref";
import { buildDrilldownHref } from "./drilldown";
import { scorecardHref } from "./scorecardDigIn";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("internal links and drills carry the current tenant", function () {
  assert.match(buildDrilldownHref({ metric: "totalRevenue", tenant: "cpg" }), /tenant=cpg/);
  assert.match(dashHref("/invoice-dash/overview", { tenant: "cpg" }), /tenant=cpg/);
  assert.match(dashHref("/invoice-dash/drilldown", { year: "2026" }, { tenant: "bf" }), /tenant=bf/);
  assert.match(scorecardHref("/invoice-dash/overview", { tenant: "cpg" }), /tenant=cpg/);
  const drill = read("app/components/ContextMenu.tsx");
  assert.match(drill, /tenant: query\.tenant \?\? \(tenantId/);
  const overview = read("app/invoice-dash/overview/page.tsx");
  assert.match(overview, /drilldown=\{\{ metric: "totalRevenue" \}\}/);
  assert.match(read("app/lib/dashHref.ts"), /tenantToken/);
  const raw = read("app/components/RawDataPage.tsx");
  assert.match(raw, /CardError/);
  assert.equal(raw.indexOf("API Error") < 0, true);
});

test("Customer 360 inner requests copy tenant from the inbound URL", function () {
  const assemble = read("app/lib/mikes360/assemble.ts");
  assert.match(assemble, /requestedTenantFromRequest/);
  assert.match(assemble, /params\.set\("tenant"/);
  const page = read("app/mikes-360/customer/page.tsx");
  assert.match(page, /querySuffix\(params, query\.tenantId\)/);
  assert.match(page, /tenant: query\.tenantId/);
  const variance = read("app/components/mikes360/CustomerVarianceSection.tsx");
  assert.match(variance, /tenant\?: string/);
  assert.match(variance, /params\.set\("tenant", filters\.tenant\)/);
  const shell = read("app/components/mikes360/shell.tsx");
  assert.match(shell, /Mikes360PickOneTenant/);
  assert.match(shell, /isPickOneTenantError/);
});

test("GL budgets UI sends the selected tenant and does not paint Pick one tenant in single", function () {
  const page = read("app/gl-dash/budgets/page.tsx");
  assert.match(page, /useSelectedTenantId/);
  assert.match(page, /\/api\/gl\/budgets" \+ querySuffix\(new URLSearchParams\(\), tenantId\)/);
  assert.match(page, /loadedFor === tenantId/);
  const route = read("app/api/gl/budgets/route.ts");
  assert.match(route, /requireGlRead/);
  assert.doesNotMatch(page, /PICK_ONE_TENANT/);
});

test("combined GL budgets UI is read-only and asks to pick one tenant", function () {
  const page = read("app/gl-dash/budgets/page.tsx");
  const detail = read("app/gl-dash/budgets/[id]/page.tsx");
  const imports = read("app/gl-dash/budgets/import/page.tsx");
  const write = read("app/api/gl/budgets/route.ts");
  const writeId = read("app/api/gl/budgets/[id]/route.ts");
  const writeImport = read("app/api/gl/budgets/import/route.ts");
  assert.match(page, /const canWrite = !!tenantId/);
  assert.match(detail, /const canWrite = !!tenantId/);
  assert.match(imports, /const canWrite = !!tenantId/);
  assert.match(page, /Pick one tenant to edit budgets/);
  assert.match(detail, /Pick one tenant to edit budgets/);
  assert.match(imports, /Pick one tenant to edit budgets/);
  assert.match(page, /canWrite \? \(/);
  assert.match(detail, /canWrite \? \(/);
  assert.match(detail, /onCreate=\{canWrite \? createVersion : undefined\}/);
  assert.match(write, /requireGlWrite/);
  assert.match(writeId, /requireGlWrite/);
  assert.match(writeImport, /requireGlWrite/);
});
