import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../../../lib/auth/sessionTenant";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../../lib/http/internalError";
import { SELF_EMAIL_CONFIRM_INVALID, USER_EMAIL_IN_USE } from "../../../../lib/auth/userEmail";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_ID = "22222222-2222-2222-2222-222222222222";
const TENANT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const FULL_EMAIL = "pat@example.com";
const NEW_EMAIL = "new@example.com";
const CONFIRM_SECRET = "unit-test-email-confirm-secret";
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
let pendingOk = true;
let otherOwnsEmail = false;
let usersUpdated = 0;
let mailerOn = true;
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

function confirmGuardsCollision(text: string) {
  return /LOWER\(BTRIM\(other\.email\)\) = /.test(text) && updateWhereChunk(text).indexOf("collision_int = 0") >= 0;
}

function execute(text: string): Record<string, unknown>[] {
  if (/FROM\s+public\.users/i.test(text) && /CAST\(id AS text\)/i.test(text)) {
    if (findFails) throw new Error(SECRET_DB);
    return userRow ? [userRow] : [];
  }
  if (text.indexOf("self_email_confirm_commit") >= 0) {
    const locked = {
      locked_n: 1,
      active_ok: userRow && userRow.active === false ? 0 : 1,
      before_email: userRow ? userRow.email : null,
    };
    if (!locked.active_ok) {
      return [{ pending_ok: 0, updated_id: null, collision_int: 0, change_hit: 0, ...locked }];
    }
    if (!pendingOk) {
      return [{ pending_ok: 0, updated_id: null, collision_int: 0, change_hit: 0, ...locked }];
    }
    const bound = boundOtherEmail(text);
    if (otherOwnsEmail && confirmGuardsCollision(text) && bound !== String(locked.before_email || "")) {
      return [
        {
          pending_ok: 1,
          change_hit: 0,
          changed_int: 1,
          collision_int: 1,
          updated_id: null,
          ...locked,
        },
      ];
    }
    usersUpdated += 1;
    if (userRow) userRow.email = bound || NEW_EMAIL;
    return [
      {
        pending_ok: 1,
        change_hit: 0,
        changed_int: 1,
        collision_int: 0,
        updated_id: USER_ID,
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
      if (text.indexOf("self_email_confirm_commit") >= 0 || text.indexOf("pg_advisory_xact_lock") >= 0) {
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

mock.module(new URL("../../../../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
  },
});

mock.module(new URL("../../../../lib/briefing/mailer.ts", import.meta.url).href, {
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

let POST: typeof import("./route").POST;
let issueEmailConfirmToken: typeof import("../../../../lib/auth/userEmailConfirm").issueEmailConfirmToken;

before(async function () {
  process.env.AUTH_SECRET = process.env.AUTH_SECRET || CONFIRM_SECRET;
  ({ POST } = await import("./route"));
  ({ issueEmailConfirmToken } = await import("../../../../lib/auth/userEmailConfirm"));
});

afterEach(function () {
  setSessionAuthForTests(null);
  findFails = false;
  pendingOk = true;
  otherOwnsEmail = false;
  usersUpdated = 0;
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
          sid: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
        },
        extra || {}
      ),
    };
  });
}

function confirmRequest(body: unknown) {
  return new Request("http://local.test/api/me/email/confirm", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function issueToken(userId?: string) {
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const issued = issueEmailConfirmToken({
      userId: userId || USER_ID,
      email: NEW_EMAIL,
      now: new Date("2026-11-19T12:00:00.000Z"),
    });
    assert.ok(issued);
    return issued!.token;
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
}

test("POST /api/me/email/confirm is 401 without a session", async function () {
  setSessionAuthForTests(async function () {
    return { user: undefined };
  });
  const res = await POST(confirmRequest({ token: issueToken() }));
  assert.equal(res.status, 401);
  assert.equal(usersUpdated, 0);
});

test("POST /api/me/email/confirm missing token is 401 and does not UPDATE", async function () {
  asUser();
  const res = await POST(confirmRequest({}));
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: SELF_EMAIL_CONFIRM_INVALID });
  assert.equal(usersUpdated, 0);
});

test("POST /api/me/email/confirm bad token is 401 and does not UPDATE", async function () {
  asUser();
  const res = await POST(confirmRequest({ token: "not-a-token" }));
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: SELF_EMAIL_CONFIRM_INVALID });
  assert.equal(usersUpdated, 0);
  assert.equal(mailCalls.length, 0);
});

test("POST /api/me/email/confirm other user's token is 401 and does not UPDATE", async function () {
  asUser();
  const res = await POST(confirmRequest({ token: issueToken(OTHER_ID) }));
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: SELF_EMAIL_CONFIRM_INVALID });
  assert.equal(usersUpdated, 0);
});

test("POST /api/me/email/confirm applies the new address, notifies the old inbox, and keeps a mask", async function () {
  asUser();
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const res = await POST(confirmRequest({ token: issueToken() }));
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.hasEmail, true);
    assert.equal(data.maskedEmail, "n***@example.com");
    assert.equal(data.pending, false);
    assert.equal(data.notice, "Email confirmed.");
    assert.equal(JSON.stringify(data).indexOf(NEW_EMAIL), -1);
    assert.equal(JSON.stringify(data).indexOf(FULL_EMAIL), -1);
    assert.equal(usersUpdated, 1);
    assert.equal(userRow && userRow.email, NEW_EMAIL);
    assert.equal(mailCalls.length, 1);
    assert.deepEqual(mailCalls[0].to, [FULL_EMAIL]);
    assert.match(mailCalls[0].subject, /changed/i);
    assert.match(mailCalls[0].text, /n\*\*\*@example\.com/);
    assert.equal(mailCalls[0].text.indexOf(NEW_EMAIL), -1);
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});

test("POST /api/me/email/confirm is 409 when another user took the address between PATCH and confirm", async function () {
  asUser();
  otherOwnsEmail = true;
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const res = await POST(confirmRequest({ token: issueToken() }));
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), { error: USER_EMAIL_IN_USE });
    assert.equal(usersUpdated, 0);
    assert.equal(userRow && userRow.email, FULL_EMAIL);
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});

test("POST /api/me/email/confirm unknown pending token is 401 and does not UPDATE", async function () {
  asUser();
  pendingOk = false;
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const res = await POST(confirmRequest({ token: issueToken() }));
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: SELF_EMAIL_CONFIRM_INVALID });
    assert.equal(usersUpdated, 0);
    assert.equal(userRow && userRow.email, FULL_EMAIL);
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});

test("POST /api/me/email/confirm demo login is 403 Forbidden", async function () {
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
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const res = await POST(confirmRequest({ token: issueToken() }));
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: "Forbidden" });
    assert.equal(usersUpdated, 0);
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});

test("POST /api/me/email/confirm inactive user is 403 and does not write", async function () {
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
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = CONFIRM_SECRET;
  try {
    const res = await POST(confirmRequest({ token: issueToken() }));
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: "Forbidden" });
    assert.equal(usersUpdated, 0);
  } finally {
    if (prev == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});

test("POST /api/me/email/confirm 500 uses internalErrorResponse and leaks no raw text", async function () {
  asUser();
  findFails = true;
  const res = await POST(confirmRequest({ token: issueToken() }));
  assert.equal(res.status, 500);
  const data = await res.json();
  assert.deepEqual(data, { error: INTERNAL_ERROR_MESSAGE, code: INTERNAL_ERROR_CODE });
  assert.equal(JSON.stringify(data).indexOf(SECRET_DB), -1);
});

test("POST /api/me/email/confirm catch uses internalErrorResponse and is not a masterNoTenant write", function () {
  const src = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
  assert.match(src, /internalErrorResponse\(e,\s*"me\/email\/confirm"\)/);
  assert.doesNotMatch(src, /allowsMasterNoTenantApi/);
});
