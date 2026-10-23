import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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
