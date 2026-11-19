import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, before, mock, test } from "node:test";
import { SELF_EMAIL_PASSWORD_INCORRECT, SELF_EMAIL_RATE_LIMITED, USER_EMAIL_IN_USE } from "./userEmail";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const src = readFileSync(new URL("./selfEmailRateLimit.ts", import.meta.url), "utf8");

let passwordMatches = true;
let attemptUserN = 0;
let attemptIpN = 0;
let changeN = 0;
let usersUpdated = 0;
let otherOwnsEmail = false;
const lockOrder: string[] = [];

function queryText(strings: TemplateStringsArray | string, values: unknown[]) {
  if (typeof strings === "string") return strings;
  const parts = Array.from(strings);
  let text = parts[0] || "";
  for (let i = 0; i < values.length; i++) {
    text += "[[" + String(values[i]) + "]]" + (parts[i + 1] || "");
  }
  return text;
}

function passwordOkFromCommit(text: string) {
  return text.indexOf("[[1]]::int = 0 /* pw_ok */") >= 0;
}

function createSql() {
  const sql: any = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const text = queryText(strings, values);
    const pending = Promise.resolve().then(function () {
      if (text.indexOf("self_email_change_commit") >= 0 || text.indexOf("pg_advisory_xact_lock") >= 0) {
        return [];
      }
      return execute(text);
    });
    return Object.assign(pending, { text: text, values: values });
  };
  sql.transaction = async function (queries: { text?: string }[]) {
    const out: unknown[] = [];
    for (let i = 0; i < queries.length; i++) {
      const text = String(queries[i] && queries[i].text ? queries[i].text : "");
      if (/pg_advisory_xact_lock/i.test(text)) {
        lockOrder.push(/email:/.test(text) ? "address" : "user");
      }
      out.push(execute(text));
    }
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

let saveSelfEmailChange: typeof import("./selfEmailRateLimit").saveSelfEmailChange;
let hashClientIp: typeof import("./selfEmailRateLimit").hashClientIp;
let selfEmailAttemptLimited: typeof import("./selfEmailRateLimit").selfEmailAttemptLimited;
let selfEmailChangeLimited: typeof import("./selfEmailRateLimit").selfEmailChangeLimited;
let trustedClientIp: typeof import("./selfEmailRateLimit").trustedClientIp;
let SELF_EMAIL_ATTEMPT_IP_MAX: typeof import("./selfEmailRateLimit").SELF_EMAIL_ATTEMPT_IP_MAX;
let SELF_EMAIL_ATTEMPT_USER_MAX: typeof import("./selfEmailRateLimit").SELF_EMAIL_ATTEMPT_USER_MAX;
let SELF_EMAIL_CHANGE_RATE_MAX: typeof import("./selfEmailRateLimit").SELF_EMAIL_CHANGE_RATE_MAX;

function boundOtherEmail(text: string) {
  const m = text.match(/LOWER\(BTRIM\(other\.email\)\) = \[\[([^\]]*)\]\]/);
  return m ? m[1] : "";
}

function execute(text: string): Record<string, unknown>[] {
  if (/crypt\(/i.test(text) && /\bAS ok\b/i.test(text)) {
    return [{ ok: passwordMatches }];
  }
  if (text.indexOf("self_email_attempt_precheck") >= 0) {
    return [{ user_n: attemptUserN, ip_n: attemptIpN }];
  }
  if (text.indexOf("self_email_change_commit") >= 0) {
    const passwordOk = passwordOkFromCommit(text);
    const locked = {
      locked_n: 1,
      active_ok: 1,
      before_email: "pat@example.com",
    };
    const bound = boundOtherEmail(text);
    const pendingInt = bound && bound !== "null" && bound !== "" && bound !== locked.before_email ? 1 : 0;
    if (selfEmailAttemptLimited(attemptUserN, attemptIpN) || selfEmailChangeLimited(changeN, true)) {
      return [
        {
          attempt_hit: selfEmailAttemptLimited(attemptUserN, attemptIpN) ? 1 : 0,
          change_hit: selfEmailChangeLimited(changeN, true) ? 1 : 0,
          pending_int: pendingInt,
          updated_id: null,
          fail_id: null,
          pending_id: null,
          ...locked,
        },
      ];
    }
    if (!passwordOk) {
      return [
        {
          attempt_hit: 0,
          change_hit: 0,
          collision_int: 0,
          pending_int: pendingInt,
          updated_id: null,
          fail_id: "fail-1",
          pending_id: null,
          ...locked,
        },
      ];
    }
    if (otherOwnsEmail && bound !== locked.before_email) {
      const taken = bound === "taken@example.com";
      if (taken) {
        return [
          {
            attempt_hit: 0,
            change_hit: 0,
            collision_int: 1,
            pending_int: pendingInt,
            updated_id: null,
            fail_id: "fail-1",
            pending_id: null,
            ...locked,
          },
        ];
      }
    }
    if (pendingInt) {
      return [
        {
          attempt_hit: 0,
          change_hit: 0,
          collision_int: 0,
          pending_int: 1,
          updated_id: null,
          fail_id: null,
          pending_id: "pend-1",
          ...locked,
        },
      ];
    }
    usersUpdated += 1;
    return [
      {
        attempt_hit: 0,
        change_hit: 0,
        collision_int: 0,
        pending_int: 0,
        updated_id: USER_ID,
        fail_id: null,
        pending_id: null,
        ...locked,
      },
    ];
  }
  return [];
}

before(async function () {
  const mod = await import("./selfEmailRateLimit");
  saveSelfEmailChange = mod.saveSelfEmailChange;
  hashClientIp = mod.hashClientIp;
  selfEmailAttemptLimited = mod.selfEmailAttemptLimited;
  selfEmailChangeLimited = mod.selfEmailChangeLimited;
  trustedClientIp = mod.trustedClientIp;
  SELF_EMAIL_ATTEMPT_IP_MAX = mod.SELF_EMAIL_ATTEMPT_IP_MAX;
  SELF_EMAIL_ATTEMPT_USER_MAX = mod.SELF_EMAIL_ATTEMPT_USER_MAX;
  SELF_EMAIL_CHANGE_RATE_MAX = mod.SELF_EMAIL_CHANGE_RATE_MAX;
});

afterEach(function () {
  passwordMatches = true;
  attemptUserN = 0;
  attemptIpN = 0;
  changeN = 0;
  usersUpdated = 0;
  otherOwnsEmail = false;
  lockOrder.length = 0;
});

test("attempt cap trips at the per-user and per-IP thresholds", function () {
  assert.equal(selfEmailAttemptLimited(SELF_EMAIL_ATTEMPT_USER_MAX - 1, 0), false);
  assert.equal(selfEmailAttemptLimited(SELF_EMAIL_ATTEMPT_USER_MAX, 0), true);
  assert.equal(selfEmailAttemptLimited(0, SELF_EMAIL_ATTEMPT_IP_MAX - 1), false);
  assert.equal(selfEmailAttemptLimited(0, SELF_EMAIL_ATTEMPT_IP_MAX), true);
  assert.equal(selfEmailChangeLimited(SELF_EMAIL_CHANGE_RATE_MAX - 1, true), false);
  assert.equal(selfEmailChangeLimited(SELF_EMAIL_CHANGE_RATE_MAX, true), true);
  assert.equal(selfEmailChangeLimited(SELF_EMAIL_CHANGE_RATE_MAX, false), false);
});

test("trusted client IP prefers Vercel, then first XFF hop, and hashes", function () {
  const vercel = trustedClientIp(
    new Request("http://local.test/api/me/email", {
      headers: {
        "x-vercel-forwarded-for": "203.0.113.9",
        "x-forwarded-for": "198.51.100.2, 203.0.113.9",
      },
    })
  );
  assert.equal(vercel, "203.0.113.9");
  const xff = trustedClientIp(
    new Request("http://local.test/api/me/email", {
      headers: { "x-forwarded-for": "198.51.100.2, 10.0.0.1" },
    })
  );
  assert.equal(xff, "198.51.100.2");
  const hashed = hashClientIp("203.0.113.9");
  assert.equal(hashed.length, 64);
  assert.equal(hashed.indexOf("203.0.113.9"), -1);
  assert.equal(hashClientIp(""), "");
});

test("saveSelfEmailChange inactive user is 403 and does not UPDATE", async function () {
  const result = await saveSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    password: "ok",
    passwordHash: "x",
    active: false,
    nextEmail: "new@example.com",
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.deepEqual(result, { ok: false, status: 403, error: "Forbidden" });
  assert.equal(usersUpdated, 0);
});

test("saveSelfEmailChange wrong password is 401 and does not UPDATE", async function () {
  passwordMatches = false;
  const result = await saveSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    password: "nope",
    passwordHash: "x",
    nextEmail: "new@example.com",
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.deepEqual(result, { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT });
  assert.equal(usersUpdated, 0);
});

test("saveSelfEmailChange trips 429 at the attempt threshold without writing", async function () {
  attemptUserN = SELF_EMAIL_ATTEMPT_USER_MAX;
  const result = await saveSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    password: "ok",
    passwordHash: "x",
    nextEmail: "new@example.com",
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.deepEqual(result, { ok: false, status: 429, error: SELF_EMAIL_RATE_LIMITED });
  assert.equal(usersUpdated, 0);
});

test("saveSelfEmailChange success UPDATEs when under the cap", async function () {
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "unit-test-email-confirm-secret";
  try {
    const result = await saveSelfEmailChange({
      userId: USER_ID,
      username: "pat",
      password: "ok",
      passwordHash: "x",
      nextEmail: "new@example.com",
      ipHash: hashClientIp("203.0.113.9"),
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.changed, false);
      assert.equal(result.pending, true);
      assert.equal(result.beforeEmail, "pat@example.com");
      assert.ok(result.confirmToken);
    }
    assert.equal(usersUpdated, 0);
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});

test("saveSelfEmailChange clearing email UPDATEs immediately", async function () {
  const result = await saveSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    password: "ok",
    passwordHash: "x",
    nextEmail: null,
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.pending, undefined);
    assert.equal(result.changed, true);
  }
  assert.equal(usersUpdated, 1);
});

test("saveSelfEmailChange takes the user lock then the address lock", async function () {
  await saveSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    password: "ok",
    passwordHash: "x",
    nextEmail: "new@example.com",
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.deepEqual(lockOrder, ["user", "address"]);
});

test("saveSelfEmailChange clearing email takes only the user lock", async function () {
  const result = await saveSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    password: "ok",
    passwordHash: "x",
    nextEmail: null,
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.equal(result.ok, true);
  assert.deepEqual(lockOrder, ["user"]);
});

test("saveSelfEmailChange re-saving the same email skips collision", async function () {
  otherOwnsEmail = true;
  const result = await saveSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    password: "ok",
    passwordHash: "x",
    nextEmail: "PAT@example.com",
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.equal(result.ok, true);
  assert.equal(usersUpdated, 1);
});

test("saveSelfEmailChange collision with another user is 409 and does not UPDATE", async function () {
  otherOwnsEmail = true;
  const result = await saveSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    password: "ok",
    passwordHash: "x",
    nextEmail: "TAKEN@example.com",
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.deepEqual(result, { ok: false, status: 409, error: USER_EMAIL_IN_USE });
  assert.equal(usersUpdated, 0);
});

test("saveSelfEmailChange collision with whitespace is 409 and does not UPDATE", async function () {
  otherOwnsEmail = true;
  const result = await saveSelfEmailChange({
    userId: USER_ID,
    username: "pat",
    password: "ok",
    passwordHash: "x",
    nextEmail: "  taken@example.com  ",
    ipHash: hashClientIp("203.0.113.9"),
  });
  assert.deepEqual(result, { ok: false, status: 409, error: USER_EMAIL_IN_USE });
  assert.equal(usersUpdated, 0);
});

test("commit SQL binds flags as 0/1 integers, never uncast booleans", function () {
  assert.match(src, /\$\{passwordOkInt\}::int/);
  assert.match(src, /FOR UPDATE/);
  assert.match(src, /\$\{id\}::uuid/);
  assert.match(src, /\$\{attemptSince\}::timestamptz/);
  assert.doesNotMatch(src, /\$\{passwordOk\}::boolean/);
  assert.doesNotMatch(src, /\$\{changed\}::boolean/);
  assert.doesNotMatch(src, /CREATE TABLE|ALTER TABLE/);
  assert.match(src, /public\.audit_events/);
  assert.match(src, /LOWER\(BTRIM\(other\.email\)\) = \$\{nextEmail\}::text/);
  assert.match(src, /other\.id <> \$\{id\}::uuid/);
  assert.match(src, /flags\.collision_int = 0/);
  assert.match(src, /hashtext\(\('email:' \|\| \$\{nextEmail\}::text\)\)/);
  assert.match(src, /IS NOT DISTINCT FROM \$\{nextEmail\}::text THEN 0/);
  assert.match(src, /'reason',\s*'collision'/);
  assert.match(src, /pending_ins/);
  assert.match(src, /self_email_confirm_commit/);
  assert.match(src, /keepSid/);
  assert.match(src, /revokedAtSec/);
  assert.match(src, /flags\.pending_int = 0/);
  assert.match(src, /MAX\(latest\.created_at\)/);
});
