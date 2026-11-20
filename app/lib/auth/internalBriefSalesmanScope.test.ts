import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseYearMonth } from "../parseYearMonth";
import {
  FAIL_CLOSED_SALESMAN_SCOPE,
  scopedSalesmanFilterValue,
} from "./salesmanFilter";
import { SALESMAN_NONE_SENTINEL } from "./userTypes";
import { resetRequestSalesmanScopeForTests } from "./salesmanRequestScope";
import {
  COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR,
  FAIL_CLOSED_INTERNAL_BRIEF_ACTOR,
  INTERNAL_BRIEF_COMPANY_TAG_HEADER,
  INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER,
  INTERNAL_BRIEF_SECRET_HEADER,
  OWNER_LACKS_ACCESS,
  encodeInternalBriefSalesmanScope,
  internalBriefActorForOwner,
  internalBriefActorFromScope,
  internalBriefActorFromSession,
  internalBriefRequest,
  internalBriefSecret,
  nestedInternalBriefRequest,
  parseInternalBriefSalesmanScopeHeader,
  requireApiTenant,
  requireApiTenantTab,
} from "./sessionTenant";

const SALESMAN_JWT = {
  isMaster: false,
  forceDemo: false,
  userType: "salesman",
  slsmanCodes: ["CT", "H"],
};

function briefReq(path: string, actor: Parameters<typeof internalBriefRequest>[3], query = "") {
  const pathWithQs = path + (query ? (query.charAt(0) === "?" ? query : "?" + query) : "");
  return internalBriefRequest(new Request("http://local.test" + pathWithQs), pathWithQs, "yb", actor);
}

test("encode/parse internal salesman scope round-trips JWT fields and company-level", function () {
  const user = internalBriefActorFromSession(SALESMAN_JWT);
  assert.equal(user.kind, "user");
  const encoded = encodeInternalBriefSalesmanScope(user);
  assert.ok(encoded);
  const parsed = parseInternalBriefSalesmanScopeHeader(encoded);
  assert.deepEqual(parsed, {
    kind: "user",
    isMaster: false,
    forceDemo: false,
    userType: "salesman",
    slsmanCodes: ["CT", "H"],
  });
  assert.equal(encodeInternalBriefSalesmanScope(COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR), JSON.stringify({ kind: "company" }));
  assert.deepEqual(parseInternalBriefSalesmanScopeHeader('{"kind":"company"}'), { kind: "company" });
  assert.equal(parseInternalBriefSalesmanScopeHeader(null), null);
  assert.equal(parseInternalBriefSalesmanScopeHeader(""), null);
  assert.equal(parseInternalBriefSalesmanScopeHeader("{not json"), null);
  assert.equal(parseInternalBriefSalesmanScopeHeader('{"kind":"nope"}'), null);
  assert.equal(parseInternalBriefSalesmanScopeHeader('{"kind":"user","slsmanCodes":"CT"}'), null);
  assert.equal(encodeInternalBriefSalesmanScope(null), null);
});

test("internalBriefRequest carries actor and strips a smuggled scope header", function () {
  const smuggled = new Request("http://local.test/api/kpis", {
    headers: { [INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER]: JSON.stringify({ kind: "company" }) },
  });
  const built = internalBriefRequest(smuggled, "/api/kpis", "yb", internalBriefActorFromSession(SALESMAN_JWT));
  assert.equal(new URL(built.url).hostname, "briefing.internal");
  const actor = parseInternalBriefSalesmanScopeHeader(built.headers.get(INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER));
  assert.equal(actor && actor.kind, "user");
  assert.deepEqual(actor && actor.slsmanCodes, ["CT", "H"]);
  const missing = internalBriefRequest(smuggled, "/api/kpis", "yb", null);
  assert.equal(missing.headers.get(INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER), null);
});

test("requireApiTenant internal: restricted salesman scope, not company-wide", async function () {
  resetRequestSalesmanScopeForTests();
  const scoped = await requireApiTenant(briefReq("/api/executive-overview", internalBriefActorFromSession(SALESMAN_JWT)));
  assert.equal(scoped.ok, true);
  if (!scoped.ok) return;
  assert.equal(scoped.companyTag, "yb");
  assert.equal(scoped.tenant, null);
  assert.equal(scoped.salesmanScope.mode, "forced");
  assert.deepEqual(scoped.salesmanScope.assignedCodes, ["CT", "H"]);
  assert.equal(
    parseYearMonth(briefReq("/api/kpis", internalBriefActorFromSession(SALESMAN_JWT)), undefined, scoped.salesmanScope)
      .salesman,
    "CT,H"
  );
  assert.equal(scopedSalesmanFilterValue("76", scoped.salesmanScope), SALESMAN_NONE_SENTINEL);
  assert.equal(scopedSalesmanFilterValue("CT,76", scoped.salesmanScope), "CT");
  assert.equal(scopedSalesmanFilterValue("all", scoped.salesmanScope), "CT,H");
});

test("requireApiTenant internal: company-level / master is unrestricted", async function () {
  resetRequestSalesmanScopeForTests();
  const company = await requireApiTenant(briefReq("/api/kpis", COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR));
  assert.equal(company.ok, true);
  if (!company.ok) return;
  assert.equal(company.salesmanScope.mode, "unrestricted");
  assert.equal(company.salesmanScope.userType, "master");
  assert.equal(
    parseYearMonth(briefReq("/api/kpis", COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR), undefined, company.salesmanScope).salesman,
    null
  );
  assert.equal(scopedSalesmanFilterValue("76", company.salesmanScope), "76");

  const masterUser = await requireApiTenant(
    briefReq(
      "/api/kpis",
      internalBriefActorFromSession({ isMaster: true, userType: "salesman", slsmanCodes: ["CT"] })
    )
  );
  assert.equal(masterUser.ok, true);
  if (!masterUser.ok) return;
  assert.equal(masterUser.salesmanScope.mode, "unrestricted");
});

test("requireApiTenant internal: missing or invalid scope fails closed (403, restricted to nothing)", async function () {
  resetRequestSalesmanScopeForTests();
  const missing = await requireApiTenant(briefReq("/api/kpis", null));
  assert.equal(missing.ok, false);
  if (missing.ok) return;
  assert.equal(missing.response.status, 403);

  const derived = internalBriefSecret();
  const invalidHeaders: Record<string, string> = {
    "x-mcubed-company-tag": "yb",
    [INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER]: "{bad",
  };
  if (derived) invalidHeaders[INTERNAL_BRIEF_SECRET_HEADER] = derived;
  const invalid = new Request("http://briefing.internal/api/kpis", {
    headers: invalidHeaders,
  });
  const bad = await requireApiTenant(invalid);
  assert.equal(bad.ok, false);
  if (bad.ok) return;
  assert.equal(bad.response.status, 403);

  const emptySalesman = await requireApiTenant(briefReq("/api/kpis", FAIL_CLOSED_INTERNAL_BRIEF_ACTOR));
  assert.equal(emptySalesman.ok, true);
  if (!emptySalesman.ok) return;
  assert.equal(emptySalesman.salesmanScope.mode, FAIL_CLOSED_SALESMAN_SCOPE.mode);
  assert.deepEqual(emptySalesman.salesmanScope.assignedCodes, []);
  assert.equal(scopedSalesmanFilterValue("CT", emptySalesman.salesmanScope), SALESMAN_NONE_SENTINEL);
});

test("requireApiTenantTab skips tab checks on internal requests (tenant is null)", async function () {
  resetRequestSalesmanScopeForTests();
  const scoped = await requireApiTenantTab(
    briefReq("/api/ask", internalBriefActorFromSession(SALESMAN_JWT)),
    "ask-mike"
  );
  assert.equal(scoped.ok, true);
  if (!scoped.ok) return;
  assert.equal(scoped.salesmanScope.mode, "forced");
});

test("internalBriefActorForOwner fails closed when user or tenant is missing", async function () {
  assert.deepEqual(await internalBriefActorForOwner({ userId: "", tenantId: "t1" }), {
    ok: false,
    error: OWNER_LACKS_ACCESS,
  });
  assert.deepEqual(await internalBriefActorForOwner({ userId: "u1", tenantId: "" }), {
    ok: false,
    error: OWNER_LACKS_ACCESS,
  });
});

test("internalBriefActorFromScope never upgrades to company-level / isMaster by default", function () {
  assert.deepEqual(internalBriefActorFromScope(null), FAIL_CLOSED_INTERNAL_BRIEF_ACTOR);
  assert.deepEqual(
    internalBriefActorFromScope({ mode: "forced", userType: "salesman", assignedCodes: ["CT", "H"] }),
    { kind: "user", userType: "salesman", slsmanCodes: ["CT", "H"] }
  );
  const master = internalBriefActorFromScope({ mode: "unrestricted", userType: "master", assignedCodes: [] });
  assert.equal(master.kind, "user");
  assert.equal(master.isMaster, true);
  assert.notEqual(master.kind, "company");
});

test("nestedInternalBriefRequest stays internal only when the parent is already verified", function () {
  const actor = internalBriefActorFromSession(SALESMAN_JWT);
  const parent = internalBriefRequest(new Request("http://cron.local/api/cron/ask-schedules"), "/api/ask", "yb", actor);
  const nested = nestedInternalBriefRequest(parent, "/api/kpis?year=2024", "acme", actor);
  assert.equal(new URL(nested.url).hostname, "briefing.internal");
  assert.equal(nested.headers.get(INTERNAL_BRIEF_COMPANY_TAG_HEADER), "acme");
  const nestedActor = parseInternalBriefSalesmanScopeHeader(nested.headers.get(INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER));
  assert.equal(nestedActor && nestedActor.kind, "user");
  assert.deepEqual(nestedActor && nestedActor.slsmanCodes, ["CT", "H"]);

  const userParent = new Request("http://local.test/api/ask", {
    headers: {
      [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: "yb",
      [INTERNAL_BRIEF_SECRET_HEADER]: "smuggled-secret",
      [INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER]: encodeInternalBriefSalesmanScope(COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR) || "",
    },
  });
  const notPromoted = nestedInternalBriefRequest(userParent, "/api/kpis", "yb", actor);
  assert.equal(new URL(notPromoted.url).hostname, "ask.local");
  assert.equal(notPromoted.headers.get(INTERNAL_BRIEF_SECRET_HEADER), null);
});

test("every internalBriefRequest caller carries salesman actor (user vs company-level)", function () {
  const root = process.cwd();
  function src(rel: string) {
    return readFileSync(join(root, rel), "utf8");
  }

  const compose = src("app/lib/briefing/compose.ts");
  assert.match(compose, /internalBriefRequest\(/);
  assert.match(compose, /ctx\.salesmanActor/);
  assert.match(compose, /FAIL_CLOSED_INTERNAL_BRIEF_ACTOR/);
  assert.match(compose, /salesmanScopeFromActor\(salesmanActor\)/);

  const scorecards = src("app/lib/briefing/scorecards.ts");
  assert.match(scorecards, /internalBriefRequest\(ctx\.request, path \+ search, ctx\.companyTag, ctx\.salesmanActor\)/);

  const briefingRun = src("app/lib/briefing/run.ts");
  assert.match(briefingRun, /COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR/);
  assert.match(briefingRun, /salesmanActor: COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR/);

  const pdf = src("app/api/executive-overview/pdf/route.ts");
  assert.match(pdf, /internalBriefActorFromSession\(tenant\)/);
  assert.match(pdf, /salesmanActor: internalBriefActorFromSession/);

  const askSend = src("app/lib/askSchedules/sendMail.ts");
  assert.match(askSend, /internalBriefRequest\(opts\.request, "\/api\/ask", job\.companyTag, salesmanActor\)/);
  assert.match(askSend, /salesmanScope: scoped\.salesmanScope/);
  assert.match(askSend, /internalBriefActorForOwner/);
  assert.match(askSend, /requireApiTenant\(toolRequest\)/);
  assert.match(askSend, /getOwnedAskScheduleJob\(opts\.userId, opts\.scheduleId\)/);
  assert.match(askSend, /internalBriefActorForOwner\(\{ userId: job\.userId, tenantId: job\.tenantId \}\)/);
  assert.match(askSend, /sessionMayAccessOwnedTenant/);
  assert.match(askSend, /if \(!asked\.ok\)/);
  assert.match(src("app/lib/askSchedules/store.ts"), /t\.active IS TRUE/);

  const askTest = src("app/api/ask/schedules/[id]/send-test/route.ts");
  assert.doesNotMatch(askTest, /internalBriefActorFromSession/);
  assert.doesNotMatch(askTest, /tenantCompanyTag/);
  assert.match(askTest, /sendTestAskScheduleMail\(\{/);
  assert.match(askTest, /userId: scoped\.tenant\.userId/);
  assert.match(askTest, /allowedTenantIds: scoped\.tenant\.allowedTenantIds/);

  const briefingTest = src("app/api/briefing/test/route.ts");
  assert.match(briefingTest, /restrictedSalesmanResponse\(scoped\.tenant\)/);
  const briefingSettings = src("app/api/briefing/settings/route.ts");
  assert.match(briefingSettings, /Array\.isArray\(body\.recipients\)/);
  assert.match(briefingSettings, /restrictedSalesmanResponse\(scoped\.tenant\)/);

  const askTools = src("app/lib/askTools.ts");
  assert.match(askTools, /nestedInternalBriefRequest\(ctx\.request, pathWithQs, ctx\.companyTag, nestedActor\(ctx\)\)/);
  assert.match(askTools, /isAskToolAuthDenied/);
  assert.match(askTools, /status: res\.status/);

  const askRun = src("app/lib/ask/run.ts");
  assert.match(askRun, /isAskToolAuthDenied\(rawResult\)/);
  assert.match(askRun, /ok: false/);

  const reportRender = src("app/lib/reports/render.ts");
  assert.match(reportRender, /internalBriefRequest\(/);
  assert.match(reportRender, /opts\.salesmanActor \|\| FAIL_CLOSED_INTERNAL_BRIEF_ACTOR/);
  assert.match(reportRender, /askContextFromRequest\(request, opts\.companyTag, filters, salesmanScope\)/);
  assert.match(reportRender, /requireApiTenant\(request\)/);

  const reportSend = src("app/lib/reports/sendMail.ts");
  assert.match(reportSend, /salesmanActor: salesmanActor \|\| FAIL_CLOSED_INTERNAL_BRIEF_ACTOR/);
  assert.match(reportSend, /internalBriefActorForOwner/);
  assert.match(reportSend, /owner\.error/);

  const reportTest = src("app/api/reports/[id]/send-test/route.ts");
  assert.match(reportTest, /internalBriefActorFromSession\(scoped\.tenant\)/);

  const mom = src("app/lib/mom/capture.ts");
  assert.match(mom, /COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR/);
  assert.match(mom, /internalBriefRequest\(opts\.request, path, tag, COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR\)/);

  const session = src("app/lib/auth/sessionTenant.ts");
  assert.match(session, /bindAndScope\(null, true\)/);
  assert.doesNotMatch(session, /bindAndScope\(\{ isMaster: true \}, false\)/);
});
