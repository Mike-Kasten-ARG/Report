import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { AUDIT_ACTIONS } from "../audit/actions";

const USER_ID = "11111111-1111-1111-1111-111111111111";

const sqlCalls: { text: string; values: unknown[] }[] = [];
let countN: unknown = 0;
let countError: Error | null = null;

function createSql() {
  const sql = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    sqlCalls.push({ text: text, values: values });
    if (countError) throw countError;
    return Promise.resolve([{ n: countN }]);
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
let selfEmailChangeRateLimited: typeof import("./selfEmailRateLimit").selfEmailChangeRateLimited;
let SELF_EMAIL_CHANGE_RATE_MAX: typeof import("./selfEmailRateLimit").SELF_EMAIL_CHANGE_RATE_MAX;
let SELF_EMAIL_CHANGE_RATE_WINDOW_MS: typeof import("./selfEmailRateLimit").SELF_EMAIL_CHANGE_RATE_WINDOW_MS;
let SELF_EMAIL_RATE_LIMITED: typeof import("./selfEmailRateLimit").SELF_EMAIL_RATE_LIMITED;

before(async function () {
  ({
    countRecentSelfEmailChanges,
    selfEmailChangeRateLimited,
    SELF_EMAIL_CHANGE_RATE_MAX,
    SELF_EMAIL_CHANGE_RATE_WINDOW_MS,
    SELF_EMAIL_RATE_LIMITED,
  } = await import("./selfEmailRateLimit"));
});

test("self email change rate limit is 3 successful changes per 24h", function () {
  assert.equal(SELF_EMAIL_CHANGE_RATE_MAX, 3);
  assert.equal(SELF_EMAIL_CHANGE_RATE_WINDOW_MS, 24 * 60 * 60 * 1000);
  assert.equal(SELF_EMAIL_RATE_LIMITED, "Too many email changes. Try again later.");
});

test("countRecentSelfEmailChanges reads masked user.email_change audit rows for the session user", async function () {
  sqlCalls.length = 0;
  countError = null;
  countN = 2;
  const now = new Date("2026-11-10T18:00:00.000Z");
  const n = await countRecentSelfEmailChanges(USER_ID, now);
  assert.equal(n, 2);
  assert.equal(sqlCalls.length, 1);
  assert.match(sqlCalls[0].text, /FROM\s+public\.audit_events/i);
  assert.match(sqlCalls[0].text, /COUNT/i);
  assert.equal(sqlCalls[0].values.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE) >= 0, true);
  assert.equal(sqlCalls[0].values.indexOf(USER_ID) >= 0, true);
  assert.equal(await selfEmailChangeRateLimited(USER_ID, now), false);

  countN = 3;
  assert.equal(await selfEmailChangeRateLimited(USER_ID, now), true);
});

test("countRecentSelfEmailChanges fails open when audit_events is missing", async function () {
  sqlCalls.length = 0;
  countError = new Error("relation \"audit_events\" does not exist");
  assert.equal(await countRecentSelfEmailChanges(USER_ID), 0);
  assert.equal(await selfEmailChangeRateLimited(USER_ID), false);
});

test("countRecentSelfEmailChanges ignores a non-uuid user id", async function () {
  sqlCalls.length = 0;
  countError = null;
  assert.equal(await countRecentSelfEmailChanges("not-a-uuid"), 0);
  assert.equal(sqlCalls.length, 0);
});
