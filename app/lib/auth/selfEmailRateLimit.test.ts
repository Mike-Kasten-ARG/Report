import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, before, mock, test } from "node:test";
import bcrypt from "bcryptjs";
import { AUDIT_ACTIONS } from "../audit/actions";
import { SELF_EMAIL_PASSWORD_INCORRECT, SELF_EMAIL_RATE_LIMITED } from "./userEmail";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const CURRENT_PASSWORD = "correct-horse";
const CRYPT_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

const sqlCalls: { text: string; values: unknown[] }[] = [];
let countN: unknown = 0;
let countError: Error | null = null;
let reauthUserN = 0;
let reauthUserNAtCommit: number | null = null;
let reauthIpN = 0;
let emailChangeN = 0;
let txnCalls = 0;
const cryptCalls: unknown[][] = [];
const compareCalls: unknown[][] = [];
const realCompare = bcrypt.compare.bind(bcrypt);
(bcrypt as { compare: typeof bcrypt.compare }).compare = function (plain: string, hash: string) {
  compareCalls.push([plain, hash]);
  return realCompare(plain, hash);
} as typeof bcrypt.compare;

function createSql() {
  const sql: any = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    sqlCalls.push({ text: text, values: values });
    if (countError && /audit_events/i.test(text)) throw countError;
    if (/pg_advisory_xact_lock/i.test(text)) return Promise.resolve([{}]);
    if (/self_email_reauth_precheck/.test(text)) {
      const limited = reauthUserN >= 5 || reauthIpN >= 20;
      return Promise.resolve([{ user_n: reauthUserN, ip_n: reauthIpN, limited: limited }]);
    }
    if (/self_email_change_commit/.test(text)) {
      const passwordOk = values[0] === true;
      const userN = reauthUserNAtCommit == null ? reauthUserN : reauthUserNAtCommit;
      const reauthHit = userN >= 5 || reauthIpN >= 20;
      const nextEmail = values[1];
      const changed = nextEmail !== "pat@example.com";
      const changeHit = changed && emailChangeN >= 3;
      if (reauthHit || changeHit) {
        return Promise.resolve([
          {
            user_n: userN,
            reauth_hit: reauthHit,
            change_hit: changeHit,
            pw_ok: passwordOk,
            updated_id: null,
            fail_id: null,
          },
        ]);
      }
      if (!passwordOk) {
        return Promise.resolve([
          { user_n: userN, reauth_hit: false, change_hit: false, pw_ok: false, updated_id: null, fail_id: "fail-1" },
        ]);
      }
      return Promise.resolve([
        { user_n: userN, reauth_hit: false, change_hit: false, pw_ok: true, updated_id: USER_ID, fail_id: null },
      ]);
    }
    if (/crypt\s*\(/i.test(text)) {
      cryptCalls.push(values.slice());
      const plain = String(values[0] || "");
      const hash = String(values[1] || "");
      if (hash.indexOf("$2b$") === 0 || hash.indexOf("$2y$") === 0) {
        return Promise.resolve([{ ok: false }]);
      }
      return Promise.resolve([{ ok: plain === CURRENT_PASSWORD && !!hash }]);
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
let saveSelfEmailChange: typeof import("./selfEmailRateLimit").saveSelfEmailChange;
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
let bcryptHash = "";

before(async function () {
  bcryptHash = await bcrypt.hash(CURRENT_PASSWORD, 4);
  ({
    countRecentSelfEmailChanges,
    saveSelfEmailChange,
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
  reauthUserNAtCommit = null;
  reauthIpN = 0;
  emailChangeN = 0;
  txnCalls = 0;
  cryptCalls.length = 0;
  compareCalls.length = 0;
});

function saveOpts(extra?: Record<string, unknown>) {
  return Object.assign(
    {
      userId: USER_ID,
      username: "pat",
      password: CURRENT_PASSWORD,
      passwordHash: bcryptHash,
      beforeEmail: "pat@example.com",
      nextEmail: "new@example.com",
      ipHash: hashClientIp("203.0.113.9"),
    },
    extra || {}
  );
}

test("self email change rate limit is 3 successful changes per 24h", function () {
  assert.equal(SELF_EMAIL_CHANGE_RATE_MAX, 3);
  assert.equal(SELF_EMAIL_CHANGE_RATE_WINDOW_MS, 24 * 60 * 60 * 1000);
  assert.equal(SELF_EMAIL_RATE_LIMITED, "Too many attempts. Try again later.");
  assert.equal(SELF_EMAIL_REAUTH_RATE_LIMITED, SELF_EMAIL_RATE_LIMITED);
});

test("failed re-auth caps are 5 per user and 20 per IP per 15 minutes", function () {
  assert.equal(SELF_EMAIL_REAUTH_USER_MAX, 5);
  assert.equal(SELF_EMAIL_REAUTH_IP_MAX, 20);
  assert.equal(SELF_EMAIL_REAUTH_WINDOW_MS, 15 * 60 * 1000);
  assert.equal(SELF_EMAIL_LOCK_NS, 872012);
  assert.equal(SELF_EMAIL_LOCK_NS === 872011, false);
});

test("Neon HTTP interpolations in the CTE are explicitly cast", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/auth/selfEmailRateLimit.ts"), "utf8");
  assert.match(src, /\$\{passwordOk\}::boolean AS ok/);
  assert.match(src, /\$\{changed\}::boolean = true/);
  assert.match(src, /\$\{opts\.nextEmail\}::text AS email/);
  assert.match(src, /\$\{SELF_EMAIL_LOCK_NS\}::int/);
  assert.match(src, /\$\{SELF_EMAIL_REAUTH_USER_MAX\}::int/);
  assert.match(src, /\$\{SELF_EMAIL_REAUTH_IP_MAX\}::int/);
  assert.match(src, /\$\{SELF_EMAIL_CHANGE_RATE_MAX\}::int/);
  assert.match(src, /\$\{ipHash\}::text/);
  assert.match(src, /\$\{username\}::text/);
  assert.match(src, /\$\{summary\}::text/);
  assert.match(src, /\$\{id\}::uuid/);
  assert.match(src, /\$\{id\}::text/);
  assert.match(src, /\$\{userId\}::text/);
  assert.match(src, /\$\{tenantId\}::uuid/);
  assert.match(src, /\$\{since\}::timestamptz/);
  assert.match(src, /\$\{reauthSince\}::timestamptz/);
  assert.match(src, /\$\{changeSince\}::timestamptz/);
  assert.match(src, /\$\{failAfterJson\}::jsonb/);
  assert.match(src, /\$\{beforeJson\}::jsonb/);
  assert.match(src, /\$\{afterJson\}::jsonb/);
  assert.match(src, /\$\{AUDIT_ACTIONS\.USER_EMAIL_CHANGE\}::text/);
  assert.match(src, /\$\{AUDIT_ACTIONS\.USER_EMAIL_CHANGE_REAUTH_FAILED\}::text/);
  assert.match(src, /\$\{AUDIT_ACTIONS\.USER_EMAIL_CHANGE_REAUTH_OK\}::text/);
  assert.match(src, /\(SELECT ok FROM pw\) = false/);
  assert.doesNotMatch(src, /\$\{passwordOk\}\s+AS ok/);
  assert.doesNotMatch(src, /\$\{changed\} = true/);
});

test("per-user failure count is only rows newer than last_ok within 15 minutes", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/auth/selfEmailRateLimit.ts"), "utf8");
  assert.match(src, /WITH last_ok AS \(/);
  assert.match(
    src,
    /created_at > COALESCE\(\(SELECT t FROM last_ok\), '-infinity'::timestamptz\)/
  );
  assert.match(src, /USER_EMAIL_CHANGE_REAUTH_OK/);
  assert.match(src, /created_at >= \$\{since\}::timestamptz/);
  assert.match(src, /created_at >= \$\{reauthSince\}::timestamptz/);
  assert.equal(SELF_EMAIL_REAUTH_WINDOW_MS, 15 * 60 * 1000);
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

test("trustedClientIp prefers x-vercel-forwarded-for, then x-forwarded-for, then request.ip", function () {
  const both = new Request("http://local.test/api/me/email", {
    headers: {
      "x-vercel-forwarded-for": "198.51.100.7",
      "x-forwarded-for": "203.0.113.9, 10.0.0.1",
    },
  });
  assert.equal(trustedClientIp(both), "198.51.100.7");
  const xf = new Request("http://local.test/api/me/email", {
    headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
  });
  assert.equal(trustedClientIp(xf), "203.0.113.9");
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

test("saveSelfEmailChange uses verifyPassword then a locked check-and-insert", async function () {
  const result = await saveSelfEmailChange(saveOpts());
  assert.deepEqual(result, { ok: true });
  assert.equal(txnCalls, 1);
  assert.ok(cryptCalls.length >= 1);
  assert.ok(compareCalls.length >= 1);
  assert.equal(
    sqlCalls.some(function (c) {
      return /pg_advisory_xact_lock/i.test(c.text);
    }),
    true
  );
  const pre = sqlCalls.find(function (c) {
    return /self_email_reauth_precheck/.test(c.text);
  });
  assert.ok(pre);
  assert.equal(pre!.values.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK) >= 0, true);
  assert.equal(pre!.values.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE) >= 0, true);
  const commit = sqlCalls.find(function (c) {
    return /self_email_change_commit/.test(c.text);
  });
  assert.ok(commit);
  assert.equal(commit!.values[0], true);
  assert.equal(JSON.stringify(commit!.values).indexOf(CURRENT_PASSWORD), -1);
  const lock = sqlCalls.find(function (c) {
    return /pg_advisory_xact_lock/i.test(c.text);
  });
  assert.ok(lock);
  assert.equal(lock!.values.indexOf(872012) >= 0, true);
});

test("saveSelfEmailChange is 429 per user without crypt or compare", async function () {
  reauthUserN = 5;
  const result = await saveSelfEmailChange(saveOpts());
  assert.deepEqual(result, { ok: false, status: 429, error: SELF_EMAIL_RATE_LIMITED });
  assert.equal(cryptCalls.length, 0);
  assert.equal(compareCalls.length, 0);
  assert.equal(txnCalls, 0);
});

test("saveSelfEmailChange is 429 per IP without crypt or compare", async function () {
  reauthIpN = 20;
  const result = await saveSelfEmailChange(saveOpts());
  assert.deepEqual(result, { ok: false, status: 429, error: SELF_EMAIL_RATE_LIMITED });
  assert.equal(cryptCalls.length, 0);
  assert.equal(compareCalls.length, 0);
});

test("saveSelfEmailChange is 401 on a wrong password and does not pass the secret into the write", async function () {
  const ipHash = hashClientIp("203.0.113.9");
  const result = await saveSelfEmailChange(
    saveOpts({ password: "wrong-password", ipHash: ipHash })
  );
  assert.deepEqual(result, { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT });
  const commit = sqlCalls.find(function (c) {
    return /self_email_change_commit/.test(c.text);
  });
  assert.ok(commit);
  assert.equal(commit!.values[0], false);
  assert.equal(commit!.values.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED) >= 0, true);
  assert.equal(JSON.stringify(commit!.values).indexOf("wrong-password"), -1);
  assert.equal(JSON.stringify(commit!.values).indexOf("203.0.113.9"), -1);
});

test("saveSelfEmailChange accepts a crypt-format $2a$ hash without bcrypt.compare", async function () {
  const result = await saveSelfEmailChange(saveOpts({ passwordHash: CRYPT_HASH }));
  assert.deepEqual(result, { ok: true });
  assert.ok(cryptCalls.length >= 1);
  assert.equal(compareCalls.length, 0);
});

test("saveSelfEmailChange lock re-check denies after a concurrent fifth failure", async function () {
  reauthUserN = 4;
  reauthUserNAtCommit = 5;
  const result = await saveSelfEmailChange(saveOpts());
  assert.deepEqual(result, { ok: false, status: 429, error: SELF_EMAIL_RATE_LIMITED });
  assert.ok(cryptCalls.length >= 1);
  assert.ok(compareCalls.length >= 1);
  assert.equal(txnCalls, 1);
});

test("commitSelfEmailChange does not reset when the 3/24h cap blocks a correct password", async function () {
  emailChangeN = 3;
  const result = await commitSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    beforeEmail: "pat@example.com",
    nextEmail: "new@example.com",
    ipHash: "",
    passwordOk: true,
  });
  assert.deepEqual(result, { ok: false, status: 429, error: SELF_EMAIL_RATE_LIMITED });
  const commit = sqlCalls.find(function (c) {
    return /self_email_change_commit/.test(c.text);
  });
  assert.ok(commit);
  assert.equal(commit!.values.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK) >= 0, true);
});

test("saveSelfEmailChange fails closed when the count query errors", async function () {
  countError = new Error('relation "audit_events" does not exist');
  const result = await saveSelfEmailChange(saveOpts());
  assert.deepEqual(result, { ok: false, status: 503, error: SELF_EMAIL_SAVE_UNAVAILABLE });
  assert.equal(cryptCalls.length, 0);
});
