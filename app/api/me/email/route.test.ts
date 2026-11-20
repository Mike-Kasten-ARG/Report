import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, before, mock, test } from "node:test";
import bcrypt from "bcryptjs";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { clientError } from "../../../lib/http/clientError";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../lib/http/internalError";
import { adminUserWriteErrorResponse } from "../../../lib/admin/userEmailWrite";
import {
  SELF_EMAIL_CONFIRM_SENT,
  SELF_EMAIL_CONFIRM_UNAVAILABLE,
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_PASSWORD_REQUIRED,
  SELF_EMAIL_RATE_LIMITED,
  SELF_EMAIL_RECIPIENT_ERROR,
  USER_EMAIL_IN_USE,
  USER_EMAIL_MAX,
} from "../../../lib/auth/userEmail";

const ATTEMPT_USER_MAX = 5;

const USER_ID = "11111111-1111-1111-1111-111111111111";
const TENANT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const FULL_EMAIL = "pat@example.com";
const NEW_EMAIL = "new@example.com";
const PASSWORD = "correct-horse";
const WRONG_PASSWORD = "wrong-password";
const B2B_PASSWORD = "correct-horse-2b";
const A2_PASSWORD = "correct-horse-2a";
const A2_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
const SECRET_DB = "secret db detail";
let b2bHash = "";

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
let passwordMatches = true;
let attemptUserN = 0;
let attemptIpN = 0;
let usersUpdated = 0;
let failInserts = 0;
let mailerOn = true;
let cryptThrows = false;
let cryptCalls = 0;
let otherOwnsEmail = false;
const mailCalls: { to: string[]; subject: string; html: string; text: string }[] = [];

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

function boundOtherEmail(text: string) {
  const m = text.match(/LOWER\(BTRIM\(other\.email\)\) = \[\[([^\]]*)\]\]/);
  return m ? m[1] : "";
}

function updateWhereChunk(text: string) {
  const start = text.search(/upd AS\s*\(\s*UPDATE public\.users/i);
  if (start < 0) return "";
  const end = text.indexOf("RETURNING", start);
  return end >= 0 ? text.slice(start, end) : text.slice(start);
}

function updateGuardsPending(text: string) {
  return updateWhereChunk(text).indexOf("pending_int = 0") >= 0;
}

function lockedRow() {
  return {
    locked_n: 1,
    active_ok: userRow && userRow.active === false ? 0 : 1,
    before_email: userRow ? userRow.email : null,
  };
}

function execute(text: string): Record<string, unknown>[] {
  if (/FROM\s+public\.users/i.test(text) && /CAST\(id AS text\)/i.test(text)) {
    if (findFails) throw new Error(SECRET_DB);
    return userRow ? [userRow] : [];
  }
  if (/crypt\(/i.test(text) && /\bAS ok\b/i.test(text)) {
    cryptCalls += 1;
    if (cryptThrows || /\$2[by]\$/.test(text)) {
      throw new Error("gen_salt: invalid salt specification");
    }
    return [{ ok: passwordMatches }];
  }
  if (text.indexOf("self_email_attempt_precheck") >= 0) {
    return [{ user_n: attemptUserN, ip_n: attemptIpN }];
  }
  if (text.indexOf("self_email_change_commit") >= 0) {
    const locked = lockedRow();
    const bound = boundOtherEmail(text);
    const wantsNewAddress = !!(bound && bound !== "null" && bound !== "" && bound !== String(locked.before_email || ""));
    const attemptHit = attemptUserN >= ATTEMPT_USER_MAX || attemptIpN >= 20;
    if (attemptHit) {
      return [
        {
          attempt_hit: 1,
          change_hit: 0,
          pending_int: 0,
          updated_id: null,
          fail_id: null,
          pending_id: null,
          ...locked,
        },
      ];
    }
    if (!locked.active_ok) {
      return [
        {
          attempt_hit: 0,
          change_hit: 0,
          pending_int: 0,
          updated_id: null,
          fail_id: null,
          pending_id: null,
          ...locked,
        },
      ];
    }
    if (!passwordOkFromCommit(text)) {
      failInserts += 1;
      attemptUserN += 1;
      return [
        {
          attempt_hit: 0,
          change_hit: 0,
          collision_int: 0,
          pending_int: 0,
          updated_id: null,
          fail_id: "fail-1",
          pending_id: null,
          ...locked,
        },
      ];
    }
    if (otherOwnsEmail && bound !== String(locked.before_email || "")) {
      if (bound === "taken@example.com") {
        failInserts += 1;
        attemptUserN += 1;
        return [
          {
            attempt_hit: 0,
            change_hit: 0,
            collision_int: 1,
            pending_int: 0,
            updated_id: null,
            fail_id: "fail-1",
            pending_id: null,
            ...locked,
          },
        ];
      }
    }
    if (wantsNewAddress && updateGuardsPending(text)) {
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
    if (userRow) userRow.email = bound === "null" || bound === "" ? null : bound;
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
      out.push(execute(String(queries[i] && queries[i].text ? queries[i].text : "")));
    }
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

mock.module(new URL("../../../lib/briefing/mailer.ts", import.meta.url).href, {
  namedExports: {
    mailerConfigured: function () {
      return mailerOn;
    },
    mailerFromAddress: function () {
      return "Ask Mike <noreply@example.com>";
    },
    sendBriefEmail: async function (opts: { to: string[]; subject: string; html: string; text: string }) {
      mailCalls.push(opts);
      return { id: "re_test" };
    },
  },
});

let GET: typeof import("./route").GET;
let PATCH: typeof import("./route").PATCH;

const CONFIRM_SECRET = "unit-test-email-confirm-secret";

before(async function () {
  b2bHash = await bcrypt.hash(B2B_PASSWORD, 4);
  process.env.AUTH_SECRET = process.env.AUTH_SECRET || CONFIRM_SECRET;
  ({ GET, PATCH } = await import("./route"));
});

afterEach(function () {
  setSessionAuthForTests(null);
  findFails = false;
  passwordMatches = true;
  attemptUserN = 0;
  attemptIpN = 0;
  usersUpdated = 0;
  failInserts = 0;
  mailerOn = true;
  cryptThrows = false;
  cryptCalls = 0;
  otherOwnsEmail = false;
  mailCalls.length = 0;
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

function asUser(extra?: Record<string, unknown>) {
  setSessionAuthForTests(async function () {
    return {
      user: Object.assign(
        {
          userId: USER_ID,
          username: "pat",
          isMaster: false,
          forceDemo: false,
          tenantId: TENANT_ID,
        },
        extra || {}
      ),
    };
  });
}

function patchRequest(body: unknown) {
  return new Request("http://local.test/api/me/email", {
    method: "PATCH",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
    body: JSON.stringify(body),
  });
}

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
  setSessionAuthForTests(async function () {
    return { user: { userId: USER_ID, username: "pat", isMaster: false } };
  });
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
  setSessionAuthForTests(async function () {
    return { user: { userId: USER_ID, username: "pat", isMaster: false } };
  });
  const res = await GET();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, { hasEmail: false, maskedEmail: null });
});

test("GET /api/me/email 500 returns a generic message", async function () {
  findFails = true;
  setSessionAuthForTests(async function () {
    return { user: { userId: USER_ID, username: "pat", isMaster: false } };
  });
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
  const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD }));
  assert.equal(res.status, 401);
});

test("PATCH /api/me/email wrong password is 401, changes nothing, and stays curated", async function () {
  asUser();
  passwordMatches = false;
  const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: WRONG_PASSWORD }));
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.deepEqual(data, { error: SELF_EMAIL_PASSWORD_INCORRECT });
  assert.equal(usersUpdated, 0);
  assert.equal(failInserts, 1);
  assert.equal(mailCalls.length, 0);
  assert.equal(userRow && userRow.email, FULL_EMAIL);
  const raw = JSON.stringify(data);
  assert.equal(raw.indexOf(WRONG_PASSWORD), -1);
  assert.equal(raw.indexOf(FULL_EMAIL), -1);
  assert.equal(raw.indexOf(SECRET_DB), -1);
});

test("PATCH /api/me/email missing password is 401 and does not write", async function () {
  asUser();
  const res = await PATCH(patchRequest({ email: NEW_EMAIL }));
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.deepEqual(data, { error: SELF_EMAIL_PASSWORD_REQUIRED });
  assert.equal(usersUpdated, 0);
  assert.equal(mailCalls.length, 0);
});

test("PATCH /api/me/email success mails the NEW address a confirm link and does not UPDATE", async function () {
  asUser();
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD }));
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.hasEmail, true);
    assert.equal(data.maskedEmail, "p***@example.com");
    assert.equal(data.pending, true);
    assert.equal(data.pendingMaskedEmail, "n***@example.com");
    assert.equal(data.notice, SELF_EMAIL_CONFIRM_SENT);
    assert.equal(JSON.stringify(data).indexOf(NEW_EMAIL), -1);
    assert.equal(JSON.stringify(data).indexOf(FULL_EMAIL), -1);
    assert.equal(usersUpdated, 0);
    assert.equal(userRow && userRow.email, FULL_EMAIL);
    assert.equal(mailCalls.length, 1);
    assert.deepEqual(mailCalls[0].to, [NEW_EMAIL]);
    assert.match(mailCalls[0].subject, /confirm/i);
    assert.match(mailCalls[0].text, /\/profile\/confirm-email\?token=/);
    assert.equal(mailCalls[0].text.indexOf(CONFIRM_SECRET), -1);
    assert.equal(mailCalls[0].html.indexOf(CONFIRM_SECRET), -1);
    assert.doesNotMatch(mailCalls[0].text, /AUTH_SECRET|NEXTAUTH_SECRET|password/i);
    assert.doesNotMatch(mailCalls[0].html, /AUTH_SECRET|NEXTAUTH_SECRET|password/i);
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});

test("PATCH /api/me/email is 503 when the confirm mailer is off and does not UPDATE", async function () {
  asUser();
  mailerOn = false;
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD }));
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: SELF_EMAIL_CONFIRM_UNAVAILABLE });
    assert.equal(usersUpdated, 0);
    assert.equal(userRow && userRow.email, FULL_EMAIL);
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});

test("PATCH /api/me/email rate limit trips at the per-user threshold", async function () {
  asUser();
  attemptUserN = ATTEMPT_USER_MAX;
  const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD }));
  assert.equal(res.status, 429);
  const data = await res.json();
  assert.deepEqual(data, { error: SELF_EMAIL_RATE_LIMITED });
  assert.equal(usersUpdated, 0);
  assert.equal(mailCalls.length, 0);
  assert.equal(userRow && userRow.email, FULL_EMAIL);
});

test("PATCH /api/me/email 500 uses internalErrorResponse and leaks no raw text", async function () {
  asUser();
  findFails = true;
  const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD }));
  assert.equal(res.status, 500);
  const data = await res.json();
  assert.deepEqual(data, { error: INTERNAL_ERROR_MESSAGE, code: INTERNAL_ERROR_CODE });
  assert.equal(JSON.stringify(data).indexOf(SECRET_DB), -1);
  assert.equal(JSON.stringify(data).indexOf("secret"), -1);
});

test("PATCH /api/me/email keeps curated 400s", async function () {
  asUser();
  const invalid = await PATCH(patchRequest({ email: "not-an-email", password: PASSWORD }));
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: "Invalid email" });

  const tooLong = "a".repeat(USER_EMAIL_MAX) + "@example.com";
  const longRes = await PATCH(patchRequest({ email: tooLong, password: PASSWORD }));
  assert.equal(longRes.status, 400);
  assert.deepEqual(await longRes.json(), { error: "Invalid email" });

  const forbidden = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD, to: "other@example.com" }));
  assert.equal(forbidden.status, 400);
  assert.deepEqual(await forbidden.json(), { error: SELF_EMAIL_RECIPIENT_ERROR });
  assert.equal(usersUpdated, 0);
});

test("PATCH /api/me/email collision with whitespace is 409, counted, and does not UPDATE", async function () {
  asUser();
  otherOwnsEmail = true;
  const res = await PATCH(patchRequest({ email: "  taken@example.com  ", password: PASSWORD }));
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: USER_EMAIL_IN_USE });
  assert.equal(usersUpdated, 0);
  assert.equal(failInserts, 1);
  assert.equal(userRow && userRow.email, FULL_EMAIL);
  assert.equal(mailCalls.length, 0);
});

test("PATCH /api/me/email collision with different case is 409, counted, and does not UPDATE", async function () {
  asUser();
  otherOwnsEmail = true;
  const res = await PATCH(patchRequest({ email: "TAKEN@example.com", password: PASSWORD }));
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: USER_EMAIL_IN_USE });
  assert.equal(usersUpdated, 0);
  assert.equal(failInserts, 1);
  assert.equal(userRow && userRow.email, FULL_EMAIL);
  assert.equal(mailCalls.length, 0);
});

test("PATCH /api/me/email own address in different case is not a collision", async function () {
  asUser();
  otherOwnsEmail = true;
  const res = await PATCH(patchRequest({ email: "PAT@example.com", password: PASSWORD }));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.hasEmail, true);
  assert.equal(data.maskedEmail, "p***@example.com");
  assert.equal(usersUpdated, 1);
  assert.equal(failInserts, 0);
});

test("PATCH /api/me/email re-saving the same email skips collision and is not a counted 409", async function () {
  asUser();
  otherOwnsEmail = true;
  const res = await PATCH(patchRequest({ email: FULL_EMAIL, password: PASSWORD }));
  assert.equal(res.status, 200);
  assert.equal(failInserts, 0);
  assert.equal(usersUpdated, 1);
});

test("PATCH /api/me/email collision 409 counts toward the attempt cap", async function () {
  asUser();
  otherOwnsEmail = true;
  for (let i = 0; i < ATTEMPT_USER_MAX; i++) {
    const res = await PATCH(patchRequest({ email: "TAKEN@example.com", password: PASSWORD }));
    assert.equal(res.status, 409, "collision try " + (i + 1));
    assert.deepEqual(await res.json(), { error: USER_EMAIL_IN_USE });
    assert.equal(failInserts, i + 1);
    assert.equal(usersUpdated, 0);
  }
  const sixth = await PATCH(patchRequest({ email: "TAKEN@example.com", password: PASSWORD }));
  assert.equal(sixth.status, 429);
  assert.deepEqual(await sixth.json(), { error: SELF_EMAIL_RATE_LIMITED });
  assert.equal(failInserts, ATTEMPT_USER_MAX);
  assert.equal(usersUpdated, 0);
});

test("PATCH /api/me/email demo login is 403 Forbidden", async function () {
  asUser({ forceDemo: true, username: "Demo" });
  userRow = {
    id: USER_ID,
    username: "Demo",
    password_hash: "x",
    is_master: false,
    force_demo: true,
    active: true,
    email: FULL_EMAIL,
  };
  const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD }));
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "Forbidden" });
  assert.equal(usersUpdated, 0);
});

test("PATCH /api/me/email catch uses internalErrorResponse", function () {
  const src = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
  assert.match(src, /internalErrorResponse\(e,\s*"me\/email"\)/);
  assert.doesNotMatch(src, /allowsMasterNoTenantApi/);
});

test("PATCH /api/me/email maps typed ClientError 404 instead of collapsing to 500", async function () {
  const src = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
  const catchIdx = src.indexOf("} catch (e)");
  assert.ok(catchIdx >= 0);
  const catchBlock = src.slice(catchIdx);
  const userEmailIdx = catchBlock.indexOf("isUserEmailError");
  const clientIdx = catchBlock.indexOf("isClientError");
  const internalIdx = catchBlock.indexOf("internalErrorResponse");
  assert.ok(userEmailIdx >= 0 && clientIdx > userEmailIdx && internalIdx > clientIdx);
  const res = adminUserWriteErrorResponse(clientError(404, "User not found"), "Failed to save email");
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: "User not found" });
  assert.notEqual(res.status, 500);
});

test("PATCH /api/me/email $2b$ hash: wrong password 401 counted, 6th 429, right password 200", async function () {
  asUser();
  userRow = {
    id: USER_ID,
    username: "pat",
    password_hash: b2bHash,
    is_master: false,
    force_demo: false,
    active: true,
    email: FULL_EMAIL,
  };
  assert.equal(b2bHash.indexOf("$2b$"), 0);

  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const ok = await PATCH(patchRequest({ email: NEW_EMAIL, password: B2B_PASSWORD }));
    assert.equal(ok.status, 200);
    assert.equal(usersUpdated, 0);
    assert.equal(failInserts, 0);
    const data = await ok.json();
    assert.equal(data.pending, true);
    assert.equal(data.maskedEmail, "p***@example.com");
    assert.equal(data.pendingMaskedEmail, "n***@example.com");
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }

  usersUpdated = 0;
  failInserts = 0;
  attemptUserN = 0;
  userRow.email = FULL_EMAIL;

  for (let i = 0; i < ATTEMPT_USER_MAX; i++) {
    const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: WRONG_PASSWORD }));
    assert.equal(res.status, 401, "wrong password try " + (i + 1));
    assert.deepEqual(await res.json(), { error: SELF_EMAIL_PASSWORD_INCORRECT });
    assert.equal(failInserts, i + 1);
    assert.equal(usersUpdated, 0);
    assert.equal(userRow.email, FULL_EMAIL);
  }
  const sixth = await PATCH(patchRequest({ email: NEW_EMAIL, password: WRONG_PASSWORD }));
  assert.equal(sixth.status, 429);
  assert.deepEqual(await sixth.json(), { error: SELF_EMAIL_RATE_LIMITED });
  assert.equal(failInserts, ATTEMPT_USER_MAX);
  assert.equal(usersUpdated, 0);
  assert.equal(cryptCalls, 0);
});

test("PATCH /api/me/email $2a$ hash goes through crypt(): wrong 401 counted, 6th 429, right 200", async function () {
  asUser();
  userRow = {
    id: USER_ID,
    username: "pat",
    password_hash: A2_HASH,
    is_master: false,
    force_demo: false,
    active: true,
    email: FULL_EMAIL,
  };
  assert.equal(A2_HASH.indexOf("$2a$"), 0);
  passwordMatches = true;

  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const ok = await PATCH(patchRequest({ email: NEW_EMAIL, password: A2_PASSWORD }));
    assert.equal(ok.status, 200);
    assert.equal(usersUpdated, 0);
    assert.equal(failInserts, 0);
    assert.ok(cryptCalls >= 1);
    const data = await ok.json();
    assert.equal(data.pending, true);
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }

  usersUpdated = 0;
  failInserts = 0;
  attemptUserN = 0;
  cryptCalls = 0;
  passwordMatches = false;
  userRow.email = FULL_EMAIL;

  for (let i = 0; i < ATTEMPT_USER_MAX; i++) {
    const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: WRONG_PASSWORD }));
    assert.equal(res.status, 401, "wrong password try " + (i + 1));
    assert.deepEqual(await res.json(), { error: SELF_EMAIL_PASSWORD_INCORRECT });
    assert.equal(failInserts, i + 1);
    assert.equal(usersUpdated, 0);
    assert.equal(userRow.email, FULL_EMAIL);
  }
  const sixth = await PATCH(patchRequest({ email: NEW_EMAIL, password: WRONG_PASSWORD }));
  assert.equal(sixth.status, 429);
  assert.deepEqual(await sixth.json(), { error: SELF_EMAIL_RATE_LIMITED });
  assert.equal(failInserts, ATTEMPT_USER_MAX);
  assert.equal(usersUpdated, 0);
  assert.ok(cryptCalls >= ATTEMPT_USER_MAX);
});

test("PATCH /api/me/email inactive user is 403 and does not write", async function () {
  asUser();
  userRow = {
    id: USER_ID,
    username: "pat",
    password_hash: "x",
    is_master: false,
    force_demo: false,
    active: false,
    email: FULL_EMAIL,
  };
  const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD }));
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "Forbidden" });
  assert.equal(usersUpdated, 0);
  assert.equal(failInserts, 0);
  assert.equal(mailCalls.length, 0);
});

test("PATCH /api/me/email crypt() outage on a non-bcrypt hash is 500 and is not counted", async function () {
  asUser();
  cryptThrows = true;
  userRow = {
    id: USER_ID,
    username: "pat",
    password_hash: "md5notbcrypt",
    is_master: false,
    force_demo: false,
    active: true,
    email: FULL_EMAIL,
  };
  const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD }));
  assert.equal(res.status, 500);
  const data = await res.json();
  assert.deepEqual(data, { error: INTERNAL_ERROR_MESSAGE, code: INTERNAL_ERROR_CODE });
  assert.equal(JSON.stringify(data).indexOf("AUTH_CRYPT"), -1);
  assert.equal(usersUpdated, 0);
  assert.equal(failInserts, 0);
  assert.ok(cryptCalls >= 1);
});
