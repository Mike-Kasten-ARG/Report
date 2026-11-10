import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterEach, before, mock, test } from "node:test";
import { AUDIT_ACTIONS } from "../audit/actions";
import { SELF_EMAIL_PASSWORD_INCORRECT } from "./userEmail";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const CURRENT_PASSWORD = "correct-horse";
const HASH = "stored-hash";

const sqlCalls: { text: string; values: unknown[] }[] = [];
let countN: unknown = 0;
let countError: Error | null = null;
let reauthUserN = 0;
let reauthIpN = 0;
let emailChangeN = 0;
let txnCalls = 0;
let pwOk = true;

function createSql() {
  const sql: any = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    sqlCalls.push({ text: text, values: values });
    if (countError && /audit_events/i.test(text)) throw countError;
    if (/pg_advisory_xact_lock/i.test(text)) return Promise.resolve([{}]);
    if (/self_email_reauth_verify/.test(text)) {
      const limited = reauthUserN >= 5 || reauthIpN >= 20;
      return Promise.resolve([
        { user_n: reauthUserN, ip_n: reauthIpN, limited: limited, pw_ok: limited ? null : pwOk },
      ]);
    }
    if (/self_email_change_commit/.test(text)) {
      const limited = emailChangeN >= 3;
      return Promise.resolve([{ n: emailChangeN, updated_id: limited ? null : USER_ID }]);
    }
    return Promise.resolve([{ n: countN }]);
  };
  sql.transaction = async function (queries: Promise<unknown>[]) {
    txnCalls += 1;
    const out = [];
    for (let i = 0; i < queries.length; i++) out.push(await queries[i]);
    return out;
  };
  return sql;
}

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
  },
});

let countRecentSelfEmailChanges: typeof import("./selfEmailRateLimit").countRecentSelfEmailChanges;
let verifySelfEmailPassword: typeof import("./selfEmailRateLimit").verifySelfEmailPassword;
let commitSelfEmailChange: typeof import("./selfEmailRateLimit").commitSelfEmailChange;
let trustedClientIp: typeof import("./selfEmailRateLimit").trustedClientIp;
let hashClientIp: typeof import("./selfEmailRateLimit").hashClientIp;
let SELF_EMAIL_CHANGE_RATE_MAX: typeof import("./selfEmailRateLimit").SELF_EMAIL_CHANGE_RATE_MAX;
let SELF_EMAIL_CHANGE_RATE_WINDOW_MS: typeof import("./selfEmailRateLimit").SELF_EMAIL_CHANGE_RATE_WINDOW_MS;
let SELF_EMAIL_REAUTH_USER_MAX: typeof import("./selfEmailRateLimit").SELF_EMAIL_REAUTH_USER_MAX;
let SELF_EMAIL_REAUTH_IP_MAX: typeof import("./selfEmailRateLimit").SELF_EMAIL_REAUTH_IP_MAX;
let SELF_EMAIL_REAUTH_WINDOW_MS: typeof import("./selfEmailRateLimit").SELF_EMAIL_REAUTH_WINDOW_MS;
let SELF_EMAIL_RATE_LIMITED: typeof import("./selfEmailRateLimit").SELF_EMAIL_RATE_LIMITED;
let SELF_EMAIL_REAUTH_RATE_LIMITED: typeof import("./selfEmailRateLimit").SELF_EMAIL_REAUTH_RATE_LIMITED;
let SELF_EMAIL_SAVE_UNAVAILABLE: typeof import("./selfEmailRateLimit").SELF_EMAIL_SAVE_UNAVAILABLE;
let SELF_EMAIL_LOCK_NS: typeof import("./selfEmailRateLimit").SELF_EMAIL_LOCK_NS;

before(async function () {
  ({
    countRecentSelfEmailChanges,
    verifySelfEmailPassword,
    commitSelfEmailChange,
    trustedClientIp,
    hashClientIp,
    SELF_EMAIL_CHANGE_RATE_MAX,
    SELF_EMAIL_CHANGE_RATE_WINDOW_MS,
    SELF_EMAIL_REAUTH_USER_MAX,
    SELF_EMAIL_REAUTH_IP_MAX,
    SELF_EMAIL_REAUTH_WINDOW_MS,
    SELF_EMAIL_RATE_LIMITED,
    SELF_EMAIL_REAUTH_RATE_LIMITED,
    SELF_EMAIL_SAVE_UNAVAILABLE,
    SELF_EMAIL_LOCK_NS,
  } = await import("./selfEmailRateLimit"));
});

afterEach(function () {
  sqlCalls.length = 0;
  countN = 0;
  countError = null;
  reauthUserN = 0;
  reauthIpN = 0;
  emailChangeN = 0;
  txnCalls = 0;
  pwOk = true;
});

test("self email change rate limit is 3 successful changes per 24h", function () {
  assert.equal(SELF_EMAIL_CHANGE_RATE_MAX, 3);
  assert.equal(SELF_EMAIL_CHANGE_RATE_WINDOW_MS, 24 * 60 * 60 * 1000);
  assert.equal(SELF_EMAIL_RATE_LIMITED, "Too many email changes. Try again later.");
});

test("failed re-auth caps are 5 per user and 20 per IP per 15 minutes", function () {
  assert.equal(SELF_EMAIL_REAUTH_USER_MAX, 5);
  assert.equal(SELF_EMAIL_REAUTH_IP_MAX, 20);
  assert.equal(SELF_EMAIL_REAUTH_WINDOW_MS, 15 * 60 * 1000);
  assert.equal(SELF_EMAIL_REAUTH_RATE_LIMITED, "Too many password attempts. Try again later.");
  assert.equal(SELF_EMAIL_LOCK_NS, 872012);
  assert.equal(SELF_EMAIL_LOCK_NS === 872011, false);
});

test("countRecentSelfEmailChanges reads masked user.email_change audit rows for the session user", async function () {
  countN = 2;
  const now = new Date("2026-11-10T18:00:00.000Z");
  const n = await countRecentSelfEmailChanges(USER_ID, now);
  assert.equal(n, 2);
  assert.equal(sqlCalls.length, 1);
  assert.match(sqlCalls[0].text, /FROM\s+public\.audit_events/i);
  assert.match(sqlCalls[0].text, /COUNT/i);
  assert.equal(sqlCalls[0].values.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE) >= 0, true);
  assert.equal(sqlCalls[0].values.indexOf(USER_ID) >= 0, true);
});

test("countRecentSelfEmailChanges fails closed when audit_events is missing", async function () {
  countError = new Error('relation "audit_events" does not exist');
  await assert.rejects(function () {
    return countRecentSelfEmailChanges(USER_ID);
  }, /audit_events/);
});

test("countRecentSelfEmailChanges rejects a non-uuid user id", async function () {
  await assert.rejects(function () {
    return countRecentSelfEmailChanges("not-a-uuid");
  }, /user id required/);
  assert.equal(sqlCalls.length, 0);
});

test("trustedClientIp uses the first x-forwarded-for hop or request.ip", function () {
  const req = new Request("http://local.test/api/me/email", {
    headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
  });
  assert.equal(trustedClientIp(req), "203.0.113.9");
  const empty = new Request("http://local.test/api/me/email");
  assert.equal(trustedClientIp(empty), "");
  const withIp = Object.assign(empty, { ip: "198.51.100.4" });
  assert.equal(trustedClientIp(withIp as Request), "198.51.100.4");
});

test("hashClientIp is sha256 of a namespaced IP and never the raw address", function () {
  const ip = "203.0.113.9";
  const hashed = hashClientIp(ip);
  const expected = createHash("sha256").update("self-email-reauth:" + ip, "utf8").digest("hex");
  assert.equal(hashed, expected);
  assert.equal(hashed.indexOf(ip), -1);
  assert.equal(hashClientIp(""), "");
});

test("verifySelfEmailPassword uses an advisory lock then check-and-insert", async function () {
  const result = await verifySelfEmailPassword({
    userId: USER_ID,
    username: "pat",
    password: CURRENT_PASSWORD,
    passwordHash: HASH,
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(txnCalls, 1);
  assert.equal(sqlCalls.some(function (c) {
    return /pg_advisory_xact_lock/i.test(c.text);
  }), true);
  assert.equal(sqlCalls.some(function (c) {
    return /self_email_reauth_verify/.test(c.text);
  }), true);
  const lock = sqlCalls.find(function (c) {
    return /pg_advisory_xact_lock/i.test(c.text);
  });
  assert.ok(lock);
  assert.equal(lock!.values.indexOf(872012) >= 0, true);
});

test("verifySelfEmailPassword is 429 per user without running the password check", async function () {
  reauthUserN = 5;
  const result = await verifySelfEmailPassword({
    userId: USER_ID,
    username: "pat",
    password: CURRENT_PASSWORD,
    passwordHash: HASH,
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.deepEqual(result, { ok: false, status: 429, error: SELF_EMAIL_REAUTH_RATE_LIMITED });
  const verify = sqlCalls.find(function (c) {
    return /self_email_reauth_verify/.test(c.text);
  });
  assert.ok(verify);
  assert.match(verify!.text, /CASE\s+WHEN\s+\(SELECT hit FROM limited\) THEN NULL/i);
});

test("verifySelfEmailPassword is 429 per IP without running the password check", async function () {
  reauthIpN = 20;
  const result = await verifySelfEmailPassword({
    userId: USER_ID,
    username: "pat",
    password: CURRENT_PASSWORD,
    passwordHash: HASH,
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.deepEqual(result, { ok: false, status: 429, error: SELF_EMAIL_REAUTH_RATE_LIMITED });
});

test("verifySelfEmailPassword is 401 on a wrong password and stores only ipHash", async function () {
  pwOk = false;
  const ipHash = hashClientIp("203.0.113.9");
  const result = await verifySelfEmailPassword({
    userId: USER_ID,
    username: "pat",
    password: "wrong-password",
    passwordHash: HASH,
    ipHash: ipHash,
  });
  assert.deepEqual(result, { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT });
  const verify = sqlCalls.find(function (c) {
    return /self_email_reauth_verify/.test(c.text);
  });
  assert.ok(verify);
  assert.equal(verify!.values.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED) >= 0, true);
  const after = verify!.values.find(function (v) {
    return typeof v === "string" && v.indexOf("ipHash") >= 0;
  });
  assert.equal(String(after), JSON.stringify({ ipHash: ipHash }));
  assert.equal(JSON.stringify(verify!.values).indexOf("203.0.113.9"), -1);
});

test("verifySelfEmailPassword fails closed when the count query errors", async function () {
  countError = new Error('relation "audit_events" does not exist');
  const result = await verifySelfEmailPassword({
    userId: USER_ID,
    username: "pat",
    password: CURRENT_PASSWORD,
    passwordHash: HASH,
    ipHash: "",
  });
  assert.deepEqual(result, { ok: false, status: 503, error: SELF_EMAIL_SAVE_UNAVAILABLE });
});

test("commitSelfEmailChange locks then inserts only under the 3/24h cap", async function () {
  const ok = await commitSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    beforeEmail: "pat@example.com",
    nextEmail: "new@example.com",
  });
  assert.deepEqual(ok, { ok: true });
  assert.equal(txnCalls, 1);
  emailChangeN = 3;
  sqlCalls.length = 0;
  txnCalls = 0;
  const limited = await commitSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    beforeEmail: "pat@example.com",
    nextEmail: "new@example.com",
  });
  assert.deepEqual(limited, { ok: false, status: 429, error: SELF_EMAIL_RATE_LIMITED });
  assert.equal(txnCalls, 1);
});

test("commitSelfEmailChange fails closed when audit_events is missing", async function () {
  countError = new Error('relation "audit_events" does not exist');
  const result = await commitSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    beforeEmail: "pat@example.com",
    nextEmail: "new@example.com",
  });
  assert.deepEqual(result, { ok: false, status: 503, error: SELF_EMAIL_SAVE_UNAVAILABLE });
});
