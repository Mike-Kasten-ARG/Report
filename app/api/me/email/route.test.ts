import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterEach, before, mock, test } from "node:test";
import bcrypt from "bcryptjs";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import {
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_PASSWORD_REQUIRED,
  SELF_EMAIL_RATE_LIMITED,
  SELF_EMAIL_RECIPIENT_ERROR,
  USER_EMAIL_MAX,
  userEmailAuditPayload,
} from "../../../lib/auth/userEmail";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_ID = "22222222-2222-2222-2222-222222222222";
const FULL_EMAIL = "pat@example.com";
const NEXT_EMAIL = "new@example.com";
const CURRENT_PASSWORD = "correct-horse";
const WRONG_PASSWORD = "wrong-password";
const CLIENT_IP = "203.0.113.9";
const VERCEL_IP = "198.51.100.7";
const GENERIC_429 = "Too many attempts. Try again later.";
const SAVE_UNAVAILABLE = "Couldn't save right now. Try again later.";
const CRYPT_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

const compareCalls: unknown[][] = [];
const realCompare = bcrypt.compare.bind(bcrypt);
(bcrypt as { compare: typeof bcrypt.compare }).compare = function (plain: string, hash: string) {
  compareCalls.push([plain, hash]);
  return realCompare(plain, hash);
} as typeof bcrypt.compare;

let bcryptHash = "";
let userRow: Record<string, unknown> | null = {
  id: USER_ID,
  username: "pat",
  password_hash: "",
  is_master: false,
  force_demo: false,
  active: true,
  email: FULL_EMAIL,
};
let findFails = false;
let emailChangeCount = 0;
let reauthUserCount = 0;
let reauthUserCountAtCommit: number | null = null;
let reauthIpCount = 0;
let countShouldThrow = false;
const updates: { email: unknown; id: unknown }[] = [];
const auditCalls: Record<string, unknown>[] = [];
const auditInserts: { action: string; values: unknown[] }[] = [];
const mailCalls: Record<string, unknown>[] = [];
const cryptCalls: unknown[][] = [];
const lockCalls: unknown[][] = [];
let mailerOn = true;
let mailShouldFail = false;
const logs: unknown[][] = [];
const originalConsoleError = console.error;

function expectedIpHash(ip: string) {
  return createHash("sha256").update("self-email-reauth:" + ip, "utf8").digest("hex");
}

function defaultUser(hash?: string) {
  return {
    id: USER_ID,
    username: "pat",
    password_hash: hash || bcryptHash,
    is_master: false,
    force_demo: false,
    active: true,
    email: FULL_EMAIL,
  };
}

function createSql() {
  const sql: any = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    if (countShouldThrow && /audit_events/i.test(text)) {
      throw new Error('relation "audit_events" does not exist');
    }
    if (/pg_advisory_xact_lock/i.test(text)) {
      lockCalls.push(values.slice());
      return Promise.resolve([{}]);
    }
    if (/self_email_reauth_precheck/.test(text)) {
      const limited = reauthUserCount >= 5 || reauthIpCount >= 20;
      return Promise.resolve([
        { user_n: reauthUserCount, ip_n: reauthIpCount, limited: limited },
      ]);
    }
    if (/self_email_change_commit/.test(text)) {
      const passwordOk = values[0] === true;
      const nextEmail = values[1] as string | null;
      const userN = reauthUserCountAtCommit == null ? reauthUserCount : reauthUserCountAtCommit;
      const snap = userEmailAuditPayload(userRow && userRow.email, nextEmail);
      const reauthHit = userN >= 5 || reauthIpCount >= 20;
      const changeHit = snap.changed && emailChangeCount >= 3;
      if (reauthHit || changeHit) {
        return Promise.resolve([
          {
            user_n: userN,
            ip_n: reauthIpCount,
            change_n: emailChangeCount,
            reauth_hit: reauthHit,
            change_hit: changeHit,
            pw_ok: passwordOk,
            updated_id: null,
            fail_id: null,
          },
        ]);
      }
      if (!passwordOk) {
        auditInserts.push({ action: "user.email_change_reauth_failed", values: values.slice() });
        reauthUserCount += 1;
        return Promise.resolve([
          {
            user_n: userN,
            ip_n: reauthIpCount,
            change_n: emailChangeCount,
            reauth_hit: false,
            change_hit: false,
            pw_ok: false,
            updated_id: null,
            fail_id: "fail-1",
          },
        ]);
      }
      updates.push({ email: nextEmail, id: USER_ID });
      if (userRow) userRow.email = nextEmail;
      if (snap.changed) {
        auditCalls.push({
          action: "user.email_change",
          targetUserId: USER_ID,
          before: snap.before,
          after: snap.after,
        });
        auditInserts.push({ action: "user.email_change", values: values.slice() });
      }
      auditInserts.push({ action: "user.email_change_reauth_ok", values: values.slice() });
      reauthUserCount = 0;
      return Promise.resolve([
        {
          user_n: userN,
          ip_n: reauthIpCount,
          change_n: emailChangeCount,
          reauth_hit: false,
          change_hit: false,
          pw_ok: true,
          updated_id: USER_ID,
          fail_id: null,
        },
      ]);
    }
    if (/FROM\s+public\.users/i.test(text) && /CAST\(id AS text\)/i.test(text)) {
      if (findFails) throw new Error("secret db detail");
      return Promise.resolve(userRow ? [userRow] : []);
    }
    if (/crypt\s*\(/i.test(text)) {
      cryptCalls.push(values.slice());
      const plain = String(values[0] || "");
      const hash = String(values[1] || "");
      if (hash.indexOf("$2b$") === 0 || hash.indexOf("$2y$") === 0) {
        return Promise.resolve([{ ok: false }]);
      }
      return Promise.resolve([{ ok: !!plain && plain === CURRENT_PASSWORD && !!hash }]);
    }
    return Promise.resolve([]);
  };
  sql.transaction = async function (queries: Promise<unknown>[]) {
    const out = [];
    for (let i = 0; i < queries.length; i++) out.push(await queries[i]);
    return out;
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

mock.module(new URL("../../../lib/briefing/mailer.ts", import.meta.url).href, {
  namedExports: {
    mailerConfigured: function () {
      return mailerOn;
    },
    sendBriefEmail: async function (opts: Record<string, unknown>) {
      mailCalls.push(opts);
      if (mailShouldFail) throw new Error("Resend request failed for " + FULL_EMAIL);
      return { id: "re_test_1" };
    },
  },
});

let GET: typeof import("./route").GET;
let PATCH: typeof import("./route").PATCH;

before(async function () {
  bcryptHash = await bcrypt.hash(CURRENT_PASSWORD, 4);
  userRow = defaultUser();
  ({ GET, PATCH } = await import("./route"));
});

function asPat(extra?: Record<string, unknown>) {
  setSessionAuthForTests(async function () {
    return { user: Object.assign({ userId: USER_ID, username: "pat", isMaster: false, forceDemo: false }, extra || {}) };
  });
}

function jsonPatch(body: unknown, extraHeaders?: Record<string, string>) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (extraHeaders) {
    const keys = Object.keys(extraHeaders);
    for (let i = 0; i < keys.length; i++) headers[keys[i]] = extraHeaders[keys[i]];
  }
  return new Request("http://local.test/api/me/email", {
    method: "PATCH",
    headers: headers,
    body: JSON.stringify(body),
  });
}

function saveBody(email: unknown, extra?: Record<string, unknown>) {
  return Object.assign({ email: email, password: CURRENT_PASSWORD }, extra || {});
}

afterEach(function () {
  setSessionAuthForTests(null);
  findFails = false;
  emailChangeCount = 0;
  reauthUserCount = 0;
  reauthUserCountAtCommit = null;
  reauthIpCount = 0;
  countShouldThrow = false;
  mailerOn = true;
  mailShouldFail = false;
  updates.length = 0;
  auditCalls.length = 0;
  auditInserts.length = 0;
  mailCalls.length = 0;
  cryptCalls.length = 0;
  compareCalls.length = 0;
  lockCalls.length = 0;
  logs.length = 0;
  console.error = originalConsoleError;
  userRow = defaultUser();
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
  userRow = Object.assign(defaultUser(), { email: null });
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
  const res = await PATCH(jsonPatch(saveBody("  New@Example.com ")));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, { hasEmail: true, maskedEmail: "n***@example.com" });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].email, "new@example.com");
  assert.equal(updates[0].id, USER_ID);
  assert.equal(updates[0].id === OTHER_ID, false);
  assert.equal(auditCalls.length, 1);
  assert.equal(auditCalls[0].targetUserId, USER_ID);

  const blocked = await PATCH(jsonPatch(saveBody(NEXT_EMAIL, { userId: OTHER_ID })));
  assert.equal(blocked.status, 400);
  assert.equal(updates.length, 1);
});

test("PATCH /api/me/email with a real bcryptjs $2b$ hash saves the correct password", async function () {
  asPat();
  assert.match(String(userRow && userRow.password_hash), /^\$2b\$/);
  const res = await PATCH(jsonPatch(saveBody("  New@Example.com ")));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, { hasEmail: true, maskedEmail: "n***@example.com" });
  assert.equal(JSON.stringify(data).indexOf("new@example.com"), -1);
  assert.equal(Object.prototype.hasOwnProperty.call(data, "email"), false);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].email, "new@example.com");
  assert.equal(updates[0].id, USER_ID);
  assert.ok(cryptCalls.length >= 1);
  assert.ok(compareCalls.length >= 1);
  assert.equal(auditCalls.length, 1);
  assert.equal(auditCalls[0].action, "user.email_change");
  assert.equal(
    auditInserts.some(function (row) {
      return row.action === "user.email_change_reauth_ok";
    }),
    true
  );
  const raw = JSON.stringify(auditCalls);
  assert.equal(raw.indexOf("new@example.com"), -1);
  assert.equal(raw.indexOf(FULL_EMAIL), -1);
  assert.equal(raw.indexOf(CURRENT_PASSWORD), -1);
});

test("PATCH /api/me/email still verifies a crypt-format $2a$ hash", async function () {
  userRow = defaultUser(CRYPT_HASH);
  asPat();
  const res = await PATCH(jsonPatch(saveBody(NEXT_EMAIL)));
  assert.equal(res.status, 200);
  assert.equal(updates.length, 1);
  assert.ok(cryptCalls.length >= 1);
  assert.equal(compareCalls.length, 0);
});

test("PATCH /api/me/email clears a blank address", async function () {
  asPat();
  const res = await PATCH(jsonPatch(saveBody("  ")));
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

test("PATCH /api/me/email is 401 when the current password is missing", async function () {
  asPat();
  const res = await PATCH(jsonPatch({ email: NEXT_EMAIL }));
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: SELF_EMAIL_PASSWORD_REQUIRED });
  assert.equal(updates.length, 0);
  assert.equal(auditCalls.length, 0);
  assert.equal(mailCalls.length, 0);
  assert.equal(cryptCalls.length, 0);
  assert.equal(compareCalls.length, 0);
});

test("PATCH /api/me/email is 401 when the current password is wrong and counts the failure", async function () {
  asPat();
  console.error = function (...args: unknown[]) {
    logs.push(args);
  };
  const res = await PATCH(jsonPatch({ email: NEXT_EMAIL, password: WRONG_PASSWORD }));
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: SELF_EMAIL_PASSWORD_INCORRECT });
  assert.equal(updates.length, 0);
  assert.equal(auditCalls.length, 0);
  assert.equal(mailCalls.length, 0);
  assert.ok(cryptCalls.length >= 1);
  assert.ok(compareCalls.length >= 1);
  assert.equal(auditInserts.length, 1);
  assert.equal(auditInserts[0].action, "user.email_change_reauth_failed");
  assert.equal(reauthUserCount, 1);
  const joined = logs
    .map(function (args) {
      return args.map(String).join(" ");
    })
    .join("\n");
  assert.equal(joined.indexOf(WRONG_PASSWORD), -1);
  assert.equal(joined.indexOf(CURRENT_PASSWORD), -1);
  assert.equal(JSON.stringify(auditInserts).indexOf(WRONG_PASSWORD), -1);
  assert.equal(SELF_EMAIL_RATE_LIMITED, GENERIC_429);
});

test("PATCH /api/me/email success sends a notice to the old address", async function () {
  asPat();
  const res = await PATCH(jsonPatch(saveBody(NEXT_EMAIL)));
  assert.equal(res.status, 200);
  assert.equal(updates.length, 1);
  assert.equal(mailCalls.length, 1);
  const mail = mailCalls[0] as { to?: string[]; subject?: string; text?: string; html?: string };
  assert.deepEqual(mail.to, [FULL_EMAIL]);
  assert.match(String(mail.subject), /changed/i);
  assert.match(String(mail.text), /n\*\*\*@example\.com/);
  assert.match(String(mail.text), /Not you\?/);
  assert.match(String(mail.html), /Not you\?/);
  assert.equal(String(mail.text).indexOf(NEXT_EMAIL), -1);
  assert.equal(JSON.stringify(mailCalls).indexOf(CURRENT_PASSWORD), -1);
});

test("PATCH /api/me/email skips the old-address notice when the mailer is unconfigured", async function () {
  asPat();
  mailerOn = false;
  const res = await PATCH(jsonPatch(saveBody(NEXT_EMAIL)));
  assert.equal(res.status, 200);
  assert.equal(updates.length, 1);
  assert.equal(mailCalls.length, 0);
});

test("PATCH /api/me/email skips the old-address notice when no old email exists", async function () {
  userRow = Object.assign(defaultUser(), { email: null });
  asPat();
  const res = await PATCH(jsonPatch(saveBody(NEXT_EMAIL)));
  assert.equal(res.status, 200);
  assert.equal(updates.length, 1);
  assert.equal(mailCalls.length, 0);
});

test("PATCH /api/me/email notice failure does not block the change", async function () {
  asPat();
  mailShouldFail = true;
  console.error = function (...args: unknown[]) {
    logs.push(args);
  };
  const res = await PATCH(jsonPatch(saveBody(NEXT_EMAIL)));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { hasEmail: true, maskedEmail: "n***@example.com" });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].email, "new@example.com");
  const joined = logs
    .map(function (args) {
      return args.map(String).join(" ");
    })
    .join("\n");
  assert.match(joined, /old-address notice failed/);
  assert.equal(joined.indexOf(FULL_EMAIL), -1);
  assert.equal(joined.indexOf(NEXT_EMAIL), -1);
  assert.equal(joined.indexOf(CURRENT_PASSWORD), -1);
  assert.match(joined, /p\*\*\*@example\.com/);
});

test("PATCH /api/me/email is 429 after 3 successful changes in 24h with generic copy", async function () {
  asPat();
  emailChangeCount = 3;
  reauthUserCount = 2;
  const res = await PATCH(jsonPatch(saveBody(NEXT_EMAIL)));
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: GENERIC_429 });
  assert.equal(updates.length, 0);
  assert.equal(auditCalls.length, 0);
  assert.equal(mailCalls.length, 0);
  assert.equal(reauthUserCount, 2);
  assert.equal(
    auditInserts.some(function (row) {
      return row.action === "user.email_change_reauth_failed";
    }),
    false
  );
  assert.equal(
    auditInserts.some(function (row) {
      return row.action === "user.email_change_reauth_ok";
    }),
    false
  );
  assert.ok(lockCalls.length >= 1);
  assert.ok(cryptCalls.length >= 1);
  assert.ok(compareCalls.length >= 1);
});

test("PATCH /api/me/email is 503 when the rate-limit count fails closed", async function () {
  asPat();
  countShouldThrow = true;
  console.error = function (...args: unknown[]) {
    logs.push(args);
  };
  const res = await PATCH(jsonPatch(saveBody(NEXT_EMAIL)));
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: SAVE_UNAVAILABLE });
  assert.equal(updates.length, 0);
  assert.equal(auditCalls.length, 0);
  assert.equal(mailCalls.length, 0);
  assert.equal(cryptCalls.length, 0);
  assert.equal(compareCalls.length, 0);
  const joined = logs
    .map(function (args) {
      return args.map(String).join(" ");
    })
    .join("\n");
  assert.equal(joined.indexOf(CURRENT_PASSWORD), -1);
  assert.equal(joined.indexOf(FULL_EMAIL), -1);
});

test("PATCH /api/me/email is 429 after 5 failed re-auth attempts with no crypt or compare", async function () {
  asPat();
  reauthUserCount = 5;
  const res = await PATCH(
    jsonPatch(saveBody(NEXT_EMAIL), { "x-forwarded-for": CLIENT_IP + ", 10.0.0.1" })
  );
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: GENERIC_429 });
  assert.equal(cryptCalls.length, 0);
  assert.equal(compareCalls.length, 0);
  assert.equal(updates.length, 0);
  assert.equal(mailCalls.length, 0);
});

test("PATCH /api/me/email is 429 after 20 failed re-auth attempts per IP", async function () {
  asPat();
  reauthIpCount = 20;
  const res = await PATCH(
    jsonPatch(saveBody(NEXT_EMAIL), { "x-forwarded-for": CLIENT_IP + ", 10.0.0.1" })
  );
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: GENERIC_429 });
  assert.equal(cryptCalls.length, 0);
  assert.equal(compareCalls.length, 0);
  assert.equal(updates.length, 0);
});

test("PATCH /api/me/email a correct save after failures resets the counter", async function () {
  asPat();
  reauthUserCount = 3;
  const saved = await PATCH(jsonPatch(saveBody(NEXT_EMAIL)));
  assert.equal(saved.status, 200);
  assert.equal(reauthUserCount, 0);
  assert.equal(
    auditInserts.some(function (row) {
      return row.action === "user.email_change_reauth_ok";
    }),
    true
  );
  const wrong = await PATCH(jsonPatch({ email: "later@example.com", password: WRONG_PASSWORD }));
  assert.equal(wrong.status, 401);
  assert.equal(reauthUserCount, 1);
});

test("PATCH /api/me/email lock re-check 429s if another request filled the cap", async function () {
  asPat();
  reauthUserCount = 4;
  reauthUserCountAtCommit = 5;
  const res = await PATCH(jsonPatch(saveBody(NEXT_EMAIL)));
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: GENERIC_429 });
  assert.ok(cryptCalls.length >= 1);
  assert.ok(compareCalls.length >= 1);
  assert.equal(updates.length, 0);
  assert.equal(
    auditInserts.some(function (row) {
      return row.action === "user.email_change_reauth_ok";
    }),
    false
  );
});

test("PATCH /api/me/email prefers x-vercel-forwarded-for on a failed re-auth", async function () {
  asPat();
  const res = await PATCH(
    jsonPatch(
      { email: NEXT_EMAIL, password: WRONG_PASSWORD },
      {
        "x-vercel-forwarded-for": VERCEL_IP,
        "x-forwarded-for": CLIENT_IP + ", 10.0.0.1",
      }
    )
  );
  assert.equal(res.status, 401);
  assert.equal(auditInserts.length, 1);
  assert.equal(auditInserts[0].action, "user.email_change_reauth_failed");
  const after = auditInserts[0].values.find(function (v) {
    return typeof v === "string" && v.indexOf("ipHash") >= 0;
  });
  assert.equal(after, JSON.stringify({ ipHash: expectedIpHash(VERCEL_IP) }));
  assert.equal(String(after).indexOf(VERCEL_IP), -1);
  assert.equal(String(after).indexOf(CLIENT_IP), -1);
  assert.equal(String(after).indexOf(WRONG_PASSWORD), -1);
});

test("PATCH /api/me/email hashes the first x-forwarded-for hop when Vercel header is absent", async function () {
  asPat();
  const res = await PATCH(
    jsonPatch(
      { email: NEXT_EMAIL, password: WRONG_PASSWORD },
      { "x-forwarded-for": CLIENT_IP + ", 10.0.0.1" }
    )
  );
  assert.equal(res.status, 401);
  const after = auditInserts[0].values.find(function (v) {
    return typeof v === "string" && v.indexOf("ipHash") >= 0;
  });
  assert.equal(after, JSON.stringify({ ipHash: expectedIpHash(CLIENT_IP) }));
});

test("PATCH /api/me/email ignores x-forwarded-host for same-origin", async function () {
  asPat();
  const blocked = await PATCH(
    jsonPatch(saveBody(NEXT_EMAIL), {
      origin: "https://evil.example",
      host: "local.test",
      "x-forwarded-host": "evil.example",
    })
  );
  assert.equal(blocked.status, 403);
  assert.equal(updates.length, 0);
  const allowed = await PATCH(
    jsonPatch(saveBody(NEXT_EMAIL), {
      origin: "https://local.test:443",
      host: "local.test",
      "x-forwarded-host": "evil.example",
    })
  );
  assert.equal(allowed.status, 200);
  assert.equal(updates.length, 1);
});

test("PATCH /api/me/email is 403 for a cross-origin browser request", async function () {
  asPat();
  const res = await PATCH(
    jsonPatch(saveBody(NEXT_EMAIL), { origin: "https://evil.example", host: "local.test" })
  );
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "Forbidden" });
  assert.equal(updates.length, 0);
  assert.equal(mailCalls.length, 0);
});

test("PATCH /api/me/email allows a same-origin Origin", async function () {
  asPat();
  const res = await PATCH(
    jsonPatch(saveBody(NEXT_EMAIL), { origin: "http://local.test", host: "local.test" })
  );
  assert.equal(res.status, 200);
  assert.equal(updates.length, 1);
  assert.equal(mailCalls.length, 1);
});
