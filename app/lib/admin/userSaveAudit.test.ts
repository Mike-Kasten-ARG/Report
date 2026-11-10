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

test("membershipsAuditChanged treats allowedTabs null and [] as distinct", function () {
  const allTabs = membershipAuditSnap([{ tenantId: "t-a", role: "admin", allowedTabs: null }]);
  const none = membershipAuditSnap([{ tenantId: "t-a", role: "admin", allowedTabs: [] }]);
  const sales = membershipAuditSnap([{ tenantId: "t-a", role: "admin", allowedTabs: ["sales", "home"] }]);
  const salesReordered = membershipAuditSnap([{ tenantId: "t-a", role: "admin", allowedTabs: ["home", "sales"] }]);
  assert.equal(membershipsAuditChanged(allTabs, none), true);
  assert.equal(membershipsAuditChanged(allTabs, sales), true);
  assert.equal(membershipsAuditChanged(sales, salesReordered), false);
});

test("membershipsAuditChanged treats userType and slsmanCodes as scope changes", function () {
  const admin = membershipAuditSnap([
    { tenantId: "t-a", role: "admin", userType: "tenant_admin", slsmanCodes: [] },
  ]);
  const salesman = membershipAuditSnap([
    { tenantId: "t-a", role: "admin", userType: "salesman", slsmanCodes: ["07"] },
  ]);
  const sameCodesReordered = membershipAuditSnap([
    { tenantId: "t-a", role: "admin", userType: "salesman", slsmanCodes: ["18", "07"] },
  ]);
  const codesFlipped = membershipAuditSnap([
    { tenantId: "t-a", role: "admin", userType: "salesman", slsmanCodes: ["07", "18"] },
  ]);
  assert.equal(membershipsAuditChanged(admin, salesman), true);
  assert.equal(membershipsAuditChanged(sameCodesReordered, codesFlipped), false);
  assert.equal(membershipsAuditChanged(admin, admin), false);
});

test("membershipAuditSnap drops blank tenantId rows", function () {
  const rows = membershipAuditSnap([
    { tenantId: "  ", role: "admin" },
    { tenantId: "t-a", role: "admin" },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tenantId, "t-a");
});

test("membership audit after-state is the stored re-read, not the raw request", function () {
  const salesman = {
    tenantId: "t-a",
    tenantName: "A",
    role: "admin",
    allowedTabs: null,
    userType: "salesman",
    slsmanCodes: ["AB"],
  };
  const admin = {
    tenantId: "t-a",
    tenantName: "A",
    role: "admin",
    allowedTabs: null,
    userType: "tenant_admin",
    slsmanCodes: [],
  };
  const beforeSalesman = membershipAuditSnap([salesman]);
  const storedSalesman = membershipAuditSnap([salesman]);
  const beforeAdmin = membershipAuditSnap([admin]);
  const storedAdmin = membershipAuditSnap([admin]);
  assert.equal(membershipsAuditChanged(beforeSalesman, storedSalesman), false);
  assert.deepEqual(storedSalesman[0].slsmanCodes, ["AB"]);
  assert.equal(membershipsAuditChanged(beforeAdmin, storedAdmin), false);
  assert.deepEqual(storedAdmin[0].slsmanCodes, []);
});
