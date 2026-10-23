import assert from "node:assert/strict";
import test from "node:test";
import {
  auditBooleanChanged,
  membershipAuditSnap,
  membershipsAuditChanged,
} from "./userSaveAudit";

test("auditBooleanChanged treats only a real flag flip as a change", function () {
  assert.equal(auditBooleanChanged(false, false), false);
  assert.equal(auditBooleanChanged(true, true), false);
  assert.equal(auditBooleanChanged(0, false), false);
  assert.equal(auditBooleanChanged(false, true), true);
  assert.equal(auditBooleanChanged(true, false), true);
});

test("membershipsAuditChanged ignores order and tenant display name", function () {
  const before = membershipAuditSnap([
    { tenantId: "t-b", tenantName: "Beta", role: "sales" },
    { tenantId: "t-a", tenantName: "Acme", role: "admin" },
  ]);
  const sameOrder = membershipAuditSnap([
    { tenantId: "t-a", tenantName: "Acme Co", role: "admin" },
    { tenantId: "t-b", tenantName: "Beta", role: "sales" },
  ]);
  assert.equal(membershipsAuditChanged(before, sameOrder), false);
});

test("membershipsAuditChanged is true for grant, revoke, or role change", function () {
  const one = membershipAuditSnap([{ tenantId: "t-a", tenantName: "Acme", role: "admin" }]);
  const granted = membershipAuditSnap([
    { tenantId: "t-a", tenantName: "Acme", role: "admin" },
    { tenantId: "t-b", tenantName: "Beta", role: "sales" },
  ]);
  const revoked = membershipAuditSnap([]);
  const roleFlip = membershipAuditSnap([{ tenantId: "t-a", tenantName: "Acme", role: "sales" }]);
  assert.equal(membershipsAuditChanged(one, granted), true);
  assert.equal(membershipsAuditChanged(granted, one), true);
  assert.equal(membershipsAuditChanged(one, revoked), true);
  assert.equal(membershipsAuditChanged(one, roleFlip), true);
});
