import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ACTION_OPTIONS,
  AUDIT_ACTIONS,
  auditActionLabel,
} from "./actions";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

test("USER_MASTER_CHANGE is a dedicated filterable action with a readable label", function () {
  assert.equal(AUDIT_ACTIONS.USER_MASTER_CHANGE, "user.master_change");
  assert.equal(AUDIT_ACTION_LABELS["user.master_change"], "Master access change");
  assert.equal(auditActionLabel("user.master_change"), "Master access change");
  let found: { value: string; label: string } | null = null;
  for (let i = 0; i < AUDIT_ACTION_OPTIONS.length; i++) {
    if (AUDIT_ACTION_OPTIONS[i].value === AUDIT_ACTIONS.USER_MASTER_CHANGE) {
      found = AUDIT_ACTION_OPTIONS[i];
      break;
    }
  }
  assert.ok(found);
  assert.equal(found && found.label, "Master access change");
  const viewer = readFileSync(join(root, "app/components/AuditTrailView.tsx"), "utf8");
  assert.match(viewer, /AUDIT_ACTION_LABELS/);
  const list = readFileSync(join(root, "app/lib/audit/list.ts"), "utf8");
  assert.match(list, /AUDIT_ACTION_OPTIONS/);
});

test("SERVICE_ESTIMATE_REVISE is reserved for part D", function () {
  assert.equal(AUDIT_ACTIONS.SERVICE_ESTIMATE_REVISE, "service.estimate.revise");
});
