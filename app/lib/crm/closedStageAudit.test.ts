import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ignoreCrmAuditWriteError, listCrmOpportunityWonDates } from "./audit";
import { crmAuditClosedStageEvent, CRM_AUDIT_EVENT_TYPES } from "./auditModel";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("create-as-Won emits opportunity.won (POST write path)", function () {
  assert.equal(crmAuditClosedStageEvent("", "Won")?.eventType, CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON);
  assert.equal(crmAuditClosedStageEvent("", "Lost")?.eventType, CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_LOST);
  assert.equal(crmAuditClosedStageEvent("", "Lead"), null);
  const post = read("app/api/crm/opportunities/route.ts");
  assert.match(post, /emitOpportunityClosedStageAudit/);
  assert.match(post, /previousStage:\s*""/);
  assert.match(post, /writeCrmAuditEvent/);
  assert.match(post, /opportunityCreated/);
  assert.match(post, /ignoreCrmAuditWriteError\("create-as-Won"/);
});

test("create-as-Won audit failure does not fail a successful create", async function () {
  let logged = "";
  const orig = console.error;
  console.error = function () {
    logged = Array.prototype.slice.call(arguments).join(" ");
  };
  try {
    await ignoreCrmAuditWriteError("create-as-Won", async function () {
      throw new Error("audit insert failed");
    });
  } finally {
    console.error = orig;
  }
  assert.match(logged, /\[crm-audit\]/);
  assert.match(logged, /create-as-Won/);
  assert.match(logged, /audit insert failed/);
  const post = read("app/api/crm/opportunities/route.ts");
  const createBlock = post.slice(post.indexOf("export async function POST"));
  assert.match(createBlock, /ignoreCrmAuditWriteError\("create-as-Won"/);
  assert.match(createBlock, /status:\s*201/);
  const ignoreBeforeReturn = createBlock.indexOf("ignoreCrmAuditWriteError");
  const return201 = createBlock.indexOf("status: 201");
  assert.ok(ignoreBeforeReturn >= 0 && return201 > ignoreBeforeReturn);
});

test("updateCrmOpportunityStage emits opportunity.won (direct stage write path)", function () {
  assert.equal(crmAuditClosedStageEvent("Quote", "Won")?.eventType, CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON);
  const src = read("app/lib/crm/opportunities.ts");
  const fn = src.slice(src.indexOf("export async function updateCrmOpportunityStage"));
  const nextFn = fn.search(/\nexport async function /);
  const body = nextFn >= 0 ? fn.slice(0, nextFn) : fn;
  assert.match(body, /emitOpportunityClosedStageAudit/);
  assert.match(body, /previousStage/);
  const audit = read("app/lib/crm/audit.ts");
  assert.match(audit, /export async function emitOpportunityClosedStageAudit/);
  assert.match(audit, /crmAuditClosedStageEvent/);
});

test("no path emits opportunity.won twice; PATCH and next-action skip updateCrmOpportunityStage", function () {
  const post = read("app/api/crm/opportunities/route.ts");
  const patch = read("app/api/crm/opportunities/[id]/route.ts");
  const nextAction = read("app/api/crm/opportunities/[id]/next-action/route.ts");
  const lib = read("app/lib/crm/opportunities.ts");
  assert.doesNotMatch(post, /updateCrmOpportunityStage/);
  assert.doesNotMatch(patch, /updateCrmOpportunityStage/);
  assert.doesNotMatch(nextAction, /updateCrmOpportunityStage/);
  assert.match(patch, /crmAuditClosedStageEvent/);
  assert.match(patch, /writeCrmAuditEvent/);
  assert.match(nextAction, /crmAuditClosedStageEvent/);
  assert.match(nextAction, /writeCrmAuditEvent/);
  assert.doesNotMatch(patch, /emitOpportunityClosedStageAudit/);
  assert.doesNotMatch(nextAction, /emitOpportunityClosedStageAudit/);
  const stageFn = lib.slice(lib.indexOf("export async function updateCrmOpportunityStage"));
  const nextFn = stageFn.search(/\nexport async function /);
  const body = nextFn >= 0 ? stageFn.slice(0, nextFn) : stageFn;
  const emits = body.match(/emitOpportunityClosedStageAudit/g) || [];
  assert.equal(emits.length, 1);
  const postFn = post.slice(post.indexOf("export async function POST"));
  const postEmits = postFn.match(/emitOpportunityClosedStageAudit/g) || [];
  assert.equal(postEmits.length, 1);
});

test("listCrmOpportunityWonDates skips the query when no opportunity ids are listed", async function () {
  const empty = await listCrmOpportunityWonDates("00000000-0000-4000-8000-000000000001", []);
  assert.deepEqual(empty, {});
  const missing = await listCrmOpportunityWonDates("00000000-0000-4000-8000-000000000001");
  assert.deepEqual(missing, {});
});
