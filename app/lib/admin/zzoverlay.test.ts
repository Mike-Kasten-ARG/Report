import assert from "node:assert/strict";
import test from "node:test";
import { membershipAuditSnap, membershipsAuditChanged } from "./userSaveAudit";

const T = "t-a";

function run(name: string, before: Record<string, unknown>, stored: Record<string, unknown>) {
  const b = membershipAuditSnap([before]);
  const a = membershipAuditSnap([stored]);
  const s = membershipAuditSnap([stored]);
  assert.equal(membershipsAuditChanged(b, a), false, name + " should not write a fake audit row");
  assert.equal(membershipsAuditChanged(b, s), false, name + " stored equals before");
  assert.deepEqual(a[0], s[0], name + " recorded after-state is the stored re-read");
}

test("p", function () {
  const sm = {
    tenantId: T,
    tenantName: "A",
    role: "admin",
    allowedTabs: null,
    userType: "salesman",
    slsmanCodes: ["AB"],
  };
  run("null-scope-fields(no write)", sm, sm);
  run("case-variant code", sm, sm);
  const ta = {
    tenantId: T,
    tenantName: "A",
    role: "admin",
    allowedTabs: null,
    userType: "tenant_admin",
    slsmanCodes: [],
  };
  run("codes on non-salesman", ta, ta);
});
