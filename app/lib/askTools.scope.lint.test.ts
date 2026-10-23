/**
 * Ask tools must consume the gated TenantScope. They never resolve session
 * or tenant themselves — the Ask route binds one object and GET handlers peek it.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();

const ASK_TOOL_FILES = [
  "app/lib/askTools.ts",
  "app/lib/collections/askTools.ts",
  "app/lib/crm/askTools.ts",
];

const RESOLVER_CALL =
  /\b(requireApiTenantScope|requireApiTenantTab|requireApiTenant|getSessionTenant|loadSessionTenant|resolveTenantScope|resolveCompanyTag|peekRequestTenantScope|bindRequestTenantScope|requestedTenantFromRequest)\s*\(/;

test("Ask tool sources never call session or tenant resolvers", function () {
  const hits: string[] = [];
  for (let i = 0; i < ASK_TOOL_FILES.length; i++) {
    const rel = ASK_TOOL_FILES[i];
    const src = readFileSync(join(ROOT, rel), "utf8");
    if (RESOLVER_CALL.test(src)) hits.push(rel + " calls a session/tenant resolver");
    if (/from\s+["'][^"']*auth\/sessionTenant["']/.test(src) && !/import\s+type\s+/.test(src)) {
      hits.push(rel + " imports sessionTenant");
    }
  }
  const tools = readFileSync(join(ROOT, "app/lib/askTools.ts"), "utf8");
  assert.match(tools, /tenantScope/, "AskContext must carry the gated TenantScope");
  assert.match(tools, /TENANT_QUERY_PARAM/, "inner Ask requests stamp ?tenant= from the gated scope");
  assert.match(tools, /TENANT_REQUEST_PARAM_KEYS/, "inner Ask requests copy inbound tenant selectors");
  assert.match(tools, /PICK_ONE_TENANT/, "single-tenant-only tools surface Pick one tenant");
  assert.match(tools, /alignmentBanner/, "GL tools forward the combined alignment banner");
  assert.match(tools, /refuseGl/, "Ask GL tools use the shared salesman lock");
  assert.match(tools, /hasGlAccessFromSalesmanByTenant/);
  assert.match(tools, /omitSalesman/, "Ask inner GL requests drop salesman=");
  assert.match(tools, /GL_ROLE_DENIED/);
  const cashFlow = readFileSync(join(ROOT, "app/api/gl/cash-flow/route.ts"), "utf8");
  assert.match(cashFlow, /requireGlRead/);
  assert.match(cashFlow, /alignmentBanner/);
  const ask = readFileSync(join(ROOT, "app/api/ask/route.ts"), "utf8");
  assert.match(ask, /companyTag: companyTag/);
  assert.match(ask, /scope\.mode === "single" \? scope\.primary\.tag : null/);
  assert.match(ask, /bindRequestTenantScope/);
  assert.match(ask, /applySalesmanSelectionToScope/);
  assert.match(ask, /tenantScope: scope/);
  const mike = readFileSync(join(ROOT, "app/components/AskMike.tsx"), "utf8");
  assert.match(mike, /fetch\("\/api\/ask" \+ askQs/);
  assert.match(mike, /askParams\.set\("tenant"/);
  assert.match(mike, /askParams\.set\("salesman"/);
  assert.match(mike, /setMessages\(\[askWelcomeMsg/);
  assert.match(mike, /askScopeRef/);
  assert.match(mike, /tenantChanged/);
  assert.match(mike, /tenantId: m\.tenantId/);
  const run = readFileSync(join(ROOT, "app/lib/ask/run.ts"), "utf8");
  assert.match(run, /selectAskHistory/);
  assert.match(run, /askPeriodLocked\(period,\s*salesBookQuestion\s*\|\|\s*topCustomersQuestion\s*\|\|\s*namedRepQuestion\)/);
  assert.doesNotMatch(run, /periodLocked:\s*true/);
  assert.match(run, /dataAnswer:\s*needsGrounding\(question\)/);
  assert.match(tools, /name: "get_product_360"[\s\S]*?tenantScope: scoped\.tenantScope/);
  assert.match(tools, /askSalesmanParam/);
  assert.match(tools, /salesmanUiFromTenantScope/);
  assert.match(tools, /querySalesmanScope/);
  assert.match(tools, /tenantScope: scoped.tenantScope/, "F2 360 tools must pass the gated tenantScope");
  assert.match(tools, /withScopedTenantTags/, "F2 dash loaders must attach resolved tenantTags");
  assert.match(tools, /askTenantOpts/, "Ask combined queries resolve tags from the session scope");
  assert.deepEqual(hits, []);
});
