import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../lib/http/internalError";
import {
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_PASSWORD_REQUIRED,
  SELF_EMAIL_RATE_LIMITED,
  SELF_EMAIL_RECIPIENT_ERROR,
  USER_EMAIL_MAX,
} from "../../../lib/auth/userEmail";

const ATTEMPT_USER_MAX = 5;

const USER_ID = "11111111-1111-1111-1111-111111111111";
const TENANT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const FULL_EMAIL = "pat@example.com";
const NEW_EMAIL = "new@example.com";
const PASSWORD = "correct-horse";
const WRONG_PASSWORD = "wrong-password";
const SECRET_DB = "secret db detail";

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
const mailCalls: { to: string[]; subject: string; html: string; text: string }[] = [];

function queryText(strings: TemplateStringsArray | string, values: unknown[]) {
  if (typeof strings === "string") return strings;
  const parts = Array.from(strings);
  let text = parts[0] || "";
  for (let i = 0; i < values.length; i++) {
    text += " " + parts[i + 1];
  }
  return text;
}

function execute(text: string): Record<string, unknown>[] {
  if (/FROM\s+public\.users/i.test(text) && /CAST\(id AS text\)/i.test(text)) {
    if (findFails) throw new Error(SECRET_DB);
    return userRow ? [userRow] : [];
  }
  if (/crypt\(/i.test(text) && /\bAS ok\b/i.test(text)) {
    return [{ ok: passwordMatches }];
  }
  if (text.indexOf("self_email_attempt_precheck") >= 0) {
    return [{ user_n: attemptUserN, ip_n: attemptIpN }];
  }
  if (text.indexOf("self_email_change_commit") >= 0) {
    const attemptHit = attemptUserN >= ATTEMPT_USER_MAX || attemptIpN >= 20;
    if (attemptHit) {
      return [{ attempt_hit: 1, change_hit: 0, updated_id: null, fail_id: null }];
    }
    if (!passwordMatches) {
      failInserts += 1;
      return [{ attempt_hit: 0, change_hit: 0, updated_id: null, fail_id: "fail-1" }];
    }
    usersUpdated += 1;
    return [{ attempt_hit: 0, change_hit: 0, updated_id: USER_ID, fail_id: null }];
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

before(async function () {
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

test("PATCH /api/me/email success sends the old-address notice and returns a mask", async function () {
  asUser();
  const res = await PATCH(patchRequest({ email: NEW_EMAIL, password: PASSWORD }));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.hasEmail, true);
  assert.equal(data.maskedEmail, "n***@example.com");
  assert.equal(JSON.stringify(data).indexOf(NEW_EMAIL), -1);
  assert.equal(JSON.stringify(data).indexOf(FULL_EMAIL), -1);
  assert.equal(usersUpdated, 1);
  assert.equal(mailCalls.length, 1);
  assert.deepEqual(mailCalls[0].to, [FULL_EMAIL]);
  assert.match(mailCalls[0].subject, /changed/i);
  assert.match(mailCalls[0].text, /Not you\?/);
  assert.match(mailCalls[0].text, /n\*\*\*@example\.com/);
  assert.equal(mailCalls[0].text.indexOf(NEW_EMAIL), -1);
  assert.equal(mailCalls[0].html.indexOf(NEW_EMAIL), -1);
  assert.doesNotMatch(mailCalls[0].text, /token|secret|password/i);
  assert.doesNotMatch(mailCalls[0].html, /token|secret|password/i);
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
