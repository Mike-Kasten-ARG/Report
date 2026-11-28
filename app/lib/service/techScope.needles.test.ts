import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

function src(rel: string): string {
  return readFileSync(rel, "utf8");
}

function countNeedle(haystack: string, needle: string): number {
  let n = 0;
  let from = 0;
  while (from < haystack.length) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) break;
    n += 1;
    from = at + needle.length;
  }
  return n;
}

/** Removing ownJobScope from any one of these handlers must fail this test. */
const OWN_JOB_ROUTES: { file: string; calls: number }[] = [
  { file: "app/api/service/estimates/route.ts", calls: 2 },
  { file: "app/api/service/estimates/[id]/route.ts", calls: 2 },
  { file: "app/api/service/estimates/[id]/present/route.ts", calls: 1 },
  { file: "app/api/service/estimates/[id]/sign/route.ts", calls: 1 },
  { file: "app/api/service/estimates/[id]/decline/route.ts", calls: 1 },
  { file: "app/api/service/estimates/[id]/revise/route.ts", calls: 1 },
  { file: "app/api/service/estimates/quick-add/route.ts", calls: 1 },
  { file: "app/api/service/estimates/[id]/options/route.ts", calls: 1 },
  { file: "app/api/service/estimates/[id]/options/[optionId]/route.ts", calls: 2 },
  { file: "app/api/service/estimates/[id]/options/[optionId]/lines/route.ts", calls: 1 },
  { file: "app/api/service/estimates/[id]/lines/[lineId]/route.ts", calls: 2 },
  { file: "app/api/service/estimates/[id]/lines/[lineId]/parts/route.ts", calls: 1 },
  { file: "app/api/service/invoices/route.ts", calls: 2 },
  { file: "app/api/service/invoices/[id]/route.ts", calls: 1 },
  { file: "app/api/service/invoices/[id]/email/route.ts", calls: 1 },
  { file: "app/api/service/payments/route.ts", calls: 2 },
];

/** Removing requireOfficeOnly from any one of these handlers must fail this test. */
const OFFICE_ROUTES: { file: string; calls: number }[] = [
  { file: "app/api/service/reports/route.ts", calls: 1 },
  { file: "app/api/service/dashboard/route.ts", calls: 1 },
  { file: "app/api/service/settings/route.ts", calls: 2 },
  { file: "app/api/service/technicians/route.ts", calls: 1 },
];

test("each estimate/invoice/payment route calls ownJobScope", function () {
  for (let i = 0; i < OWN_JOB_ROUTES.length; i++) {
    const row = OWN_JOB_ROUTES[i];
    const body = src(row.file);
    assert.match(body, /from ["'].*techScope["']/);
    assert.equal(countNeedle(body, "ownJobScope("), row.calls, row.file + " ownJobScope count");
    assert.ok(countNeedle(body, "scope.techId") >= row.calls, row.file + " scope.techId count");
  }
});

test("reports, dashboard, settings, technician-list call requireOfficeOnly", function () {
  for (let i = 0; i < OFFICE_ROUTES.length; i++) {
    const row = OFFICE_ROUTES[i];
    const body = src(row.file);
    assert.match(body, /from ["'].*techScope["']/);
    assert.equal(countNeedle(body, "requireOfficeOnly("), row.calls, row.file + " requireOfficeOnly count");
  }
});

test("own-job SQL helpers live in techScope, not JSON wrappers", function () {
  const helper = src("app/lib/service/techScope.ts");
  assert.match(helper, /pushOwnJobExists/);
  assert.match(helper, /pushOwnAssignedJob/);
  assert.match(helper, /service_jobs _own_job/);
  assert.match(helper, /technician_id/);
  assert.equal(countNeedle(src("app/api/service/_d.ts"), "ownJobScope"), 0);
  assert.equal(countNeedle(src("app/lib/service/routeHandler.ts"), "ownJobScope"), 0);
  assert.equal(countNeedle(src("app/lib/service/b/api.ts"), "ownJobScope"), 0);
  assert.equal(countNeedle(src("app/api/service/_d.ts"), "requireOfficeOnly"), 0);
  assert.equal(countNeedle(src("app/lib/service/routeHandler.ts"), "requireOfficeOnly"), 0);
});

test("createEstimate requires the assigned job before taking a number", function () {
  const body = src("app/lib/service/estimatesStore.ts");
  const start = body.indexOf("export async function createEstimate");
  const end = body.indexOf("export async function renameEstimate");
  assert.ok(start >= 0 && end > start);
  const create = body.slice(start, end);
  const jobCheck = create.indexOf("await requireJob(");
  const number = create.indexOf("nextNumber(");
  assert.ok(jobCheck >= 0, "createEstimate must call requireJob");
  assert.ok(number >= 0, "createEstimate must still take a number");
  assert.ok(jobCheck < number, "requireJob must run before nextNumber");
  assert.match(create, /pushOwnAssignedJob/);
});

test("techScope documents Master-as-manager until B2/PR 8", function () {
  const helper = src("app/lib/service/techScope.ts");
  assert.match(helper, /Masters-only today/);
  assert.match(helper, /auth\.ts:108/);
  assert.match(helper, /PR 8 depends on this PR/);
  assert.match(helper, /DENIED_OWN_JOB_TECH_ID/);
  assert.match(helper, /_own_job\.tenant_id/);
});
