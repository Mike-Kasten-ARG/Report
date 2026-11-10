import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { SELF_EMAIL_RECIPIENT_ERROR, USER_EMAIL_MAX, userEmailAuditPayload } from "../../../lib/auth/userEmail";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_ID = "22222222-2222-2222-2222-222222222222";
const FULL_EMAIL = "pat@example.com";
const NEXT_EMAIL = "new@example.com";

let userRow: Record<string, unknown> | null = {
  id: USER_ID,
  username: "pat",
  password_hash: "x",
  is_master: false,
  force_demo: false,
  active: true,
  email: FULL_EMAIL,
};
let findFails = false;
const updates: { email: unknown; id: unknown }[] = [];
const auditCalls: Record<string, unknown>[] = [];

function createSql() {
  const sql = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    if (/UPDATE\s+public\.users/i.test(text) && /SET email/i.test(text)) {
      updates.push({ email: values[0], id: values[1] });
      if (userRow) userRow.email = values[0] as string | null;
      return Promise.resolve([]);
    }
    if (/FROM\s+public\.users/i.test(text) && /CAST\(id AS text\)/i.test(text)) {
      if (findFails) throw new Error("secret db detail");
      return Promise.resolve(userRow ? [userRow] : []);
    }
    return Promise.resolve([]);
  };
  return sql;
}

mock.module(new URL("../../../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
  },
});

mock.module(new URL("../../../lib/audit/index.ts", import.meta.url).href, {
  namedExports: {
    AUDIT_ACTIONS: { USER_EMAIL_CHANGE: "user.email_change" },
    auditUserEmailChange: async function (input: {
      targetUserId?: string;
      beforeEmail?: unknown;
      afterEmail?: unknown;
    }) {
      const snap = userEmailAuditPayload(input.beforeEmail, input.afterEmail);
      auditCalls.push({
        action: "user.email_change",
        targetUserId: input.targetUserId,
        before: snap.before,
        after: snap.after,
      });
    },
  },
});

let GET: typeof import("./route").GET;
let PATCH: typeof import("./route").PATCH;

before(async function () {
  ({ GET, PATCH } = await import("./route"));
});

function asPat(extra?: Record<string, unknown>) {
  setSessionAuthForTests(async function () {
    return { user: Object.assign({ userId: USER_ID, username: "pat", isMaster: false, forceDemo: false }, extra || {}) };
  });
}

function jsonPatch(body: unknown) {
  return new Request("http://local.test/api/me/email", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(function () {
  setSessionAuthForTests(null);
  findFails = false;
  updates.length = 0;
  auditCalls.length = 0;
  userRow = {
    id: USER_ID,
    username: "pat",
    password_hash: "x",
    is_master: false,
    force_demo: false,
    active: true,
    email: FULL_EMAIL,
  };
});

test("GET /api/me/email is 200 for a Master with no tenant selected", async function () {
  setSessionAuthForTests(async function () {
    return { user: { userId: USER_ID, username: "master", isMaster: true, tenantId: "" } };
  });
  const res = await GET();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.hasEmail, true);
  assert.equal(data.maskedEmail, "p***@example.com");
  assert.equal(JSON.stringify(data).indexOf(FULL_EMAIL), -1);
});

test("GET /api/me/email is 401 without a session", async function () {
  setSessionAuthForTests(async function () {
    return { user: undefined };
  });
  const res = await GET();
  assert.equal(res.status, 401);
});

test("GET /api/me/email returns a masked address and never the full one", async function () {
  asPat();
  const res = await GET();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.hasEmail, true);
  assert.equal(data.maskedEmail, "p***@example.com");
  const raw = JSON.stringify(data);
  assert.equal(raw.indexOf(FULL_EMAIL), -1);
  assert.equal(Object.prototype.hasOwnProperty.call(data, "email"), false);
});

test("GET /api/me/email reports no email without leaking a value", async function () {
  userRow = {
    id: USER_ID,
    username: "pat",
    password_hash: "x",
    is_master: false,
    force_demo: false,
    active: true,
    email: null,
  };
  asPat();
  const res = await GET();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, { hasEmail: false, maskedEmail: null });
});

test("GET /api/me/email 500 returns a generic message", async function () {
  findFails = true;
  asPat();
  const res = await GET();
  assert.equal(res.status, 500);
  const data = await res.json();
  assert.deepEqual(data, { error: "Failed to load email" });
  assert.equal(JSON.stringify(data).indexOf("secret"), -1);
});

test("PATCH /api/me/email is 401 without a session", async function () {
  setSessionAuthForTests(async function () {
    return { user: undefined };
  });
  const res = await PATCH(jsonPatch({ email: NEXT_EMAIL }));
  assert.equal(res.status, 401);
  assert.equal(updates.length, 0);
});

test("PATCH /api/me/email no-tenant Master saves only their own users row", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: { userId: USER_ID, username: "master", isMaster: true, tenantId: "", forceDemo: false },
    };
  });
  const res = await PATCH(jsonPatch({ email: "  New@Example.com " }));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, { hasEmail: true, maskedEmail: "n***@example.com" });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].email, "new@example.com");
  assert.equal(updates[0].id, USER_ID);
  assert.equal(updates[0].id === OTHER_ID, false);
  assert.equal(auditCalls.length, 1);
  assert.equal(auditCalls[0].targetUserId, USER_ID);

  const blocked = await PATCH(jsonPatch({ email: NEXT_EMAIL, userId: OTHER_ID }));
  assert.equal(blocked.status, 400);
  assert.equal(updates.length, 1);
});

test("PATCH /api/me/email sets the session user's email and returns the mask", async function () {
  asPat();
  const res = await PATCH(jsonPatch({ email: "  New@Example.com " }));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, { hasEmail: true, maskedEmail: "n***@example.com" });
  assert.equal(JSON.stringify(data).indexOf("new@example.com"), -1);
  assert.equal(Object.prototype.hasOwnProperty.call(data, "email"), false);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].email, "new@example.com");
  assert.equal(updates[0].id, USER_ID);
  assert.equal(auditCalls.length, 1);
  assert.equal(auditCalls[0].action, "user.email_change");
  assert.equal(auditCalls[0].targetUserId, USER_ID);
  const raw = JSON.stringify(auditCalls);
  assert.equal(raw.indexOf("new@example.com"), -1);
  assert.equal(raw.indexOf(FULL_EMAIL), -1);
});

test("PATCH /api/me/email clears a blank address", async function () {
  asPat();
  const res = await PATCH(jsonPatch({ email: "  " }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { hasEmail: false, maskedEmail: null });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].email, null);
  assert.equal(updates[0].id, USER_ID);
  assert.equal(auditCalls.length, 1);
  assert.equal((auditCalls[0].after as { cleared?: boolean }).cleared, true);
});

test("PATCH /api/me/email is 403 for demo and force_demo users", async function () {
  asPat({ forceDemo: true });
  const demoRes = await PATCH(jsonPatch({ email: NEXT_EMAIL }));
  assert.equal(demoRes.status, 403);
  assert.deepEqual(await demoRes.json(), { error: "Forbidden" });
  assert.equal(updates.length, 0);

  asPat();
  if (userRow) userRow.force_demo = true;
  const forceRes = await PATCH(jsonPatch({ email: NEXT_EMAIL }));
  assert.equal(forceRes.status, 403);
  assert.equal(updates.length, 0);
});

test("PATCH /api/me/email rejects user id, target, and recipient fields with 400", async function () {
  asPat();
  const bodies = [
    { email: NEXT_EMAIL, userId: OTHER_ID },
    { email: NEXT_EMAIL, target: OTHER_ID },
    { email: NEXT_EMAIL, to: "other@example.com" },
    { email: NEXT_EMAIL, cc: "cc@example.com" },
  ];
  for (let i = 0; i < bodies.length; i++) {
    const res = await PATCH(jsonPatch(bodies[i]));
    assert.equal(res.status, 400, "status for " + JSON.stringify(bodies[i]));
    const data = await res.json();
    assert.equal(data.error, SELF_EMAIL_RECIPIENT_ERROR);
  }
  assert.equal(updates.length, 0);
});

test("PATCH /api/me/email rejects invalid email with 400", async function () {
  asPat();
  const res = await PATCH(jsonPatch({ email: "not-an-email" }));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "Invalid email" });
  assert.equal(updates.length, 0);
});

test("PATCH /api/me/email 500 returns a generic message", async function () {
  findFails = true;
  asPat();
  const res = await PATCH(jsonPatch({ email: NEXT_EMAIL }));
  assert.equal(res.status, 500);
  const data = await res.json();
  assert.deepEqual(data, { error: "Failed to save email" });
  assert.equal(JSON.stringify(data).indexOf("secret"), -1);
  assert.equal(updates.length, 0);
});

test("PATCH /api/me/email rejects an address longer than 254", async function () {
  asPat();
  const atDomain = "@example.com";
  const tooLong = "a".repeat(USER_EMAIL_MAX - atDomain.length + 1) + atDomain;
  const res = await PATCH(jsonPatch({ email: tooLong }));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "Invalid email" });
  assert.equal(updates.length, 0);
});
