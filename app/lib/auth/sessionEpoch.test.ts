import assert from "node:assert/strict";
import { afterEach, before, test } from "node:test";
import { readFileSync } from "node:fs";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const ADMIN_ID = "99999999-9999-9999-9999-999999999999";
const KEEP_SID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const OTHER_SID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

let keepRows: Record<string, unknown>[] = [];

let emailSessionStillValid: typeof import("./sessionEpoch").emailSessionStillValid;
let lookupEmailSessionKeep: typeof import("./sessionEpoch").lookupEmailSessionKeep;
let clearEmailSessionKeepCache: typeof import("./sessionEpoch").clearEmailSessionKeepCache;
let sessionSidFromUnknown: typeof import("./sessionEpoch").sessionSidFromUnknown;
let revokedAtSecFromDate: typeof import("./sessionEpoch").revokedAtSecFromDate;
let setEmailSessionKeepQueryForTests: typeof import("./sessionEpoch").setEmailSessionKeepQueryForTests;

function keepFromRow(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  const revokedAtSec = Number(row.revoked_at_sec);
  if (!Number.isFinite(revokedAtSec) || revokedAtSec <= 0) return null;
  return { keepSid: String(row.keep_sid || "").trim(), revokedAtSec: Math.floor(revokedAtSec) };
}

function defaultKeepQuery() {
  return async function () {
    return keepFromRow(keepRows[0]);
  };
}

before(async function () {
  const mod = await import("./sessionEpoch");
  emailSessionStillValid = mod.emailSessionStillValid;
  lookupEmailSessionKeep = mod.lookupEmailSessionKeep;
  clearEmailSessionKeepCache = mod.clearEmailSessionKeepCache;
  sessionSidFromUnknown = mod.sessionSidFromUnknown;
  revokedAtSecFromDate = mod.revokedAtSecFromDate;
  setEmailSessionKeepQueryForTests = mod.setEmailSessionKeepQueryForTests;
  setEmailSessionKeepQueryForTests(defaultKeepQuery());
});

afterEach(function () {
  keepRows = [];
  clearEmailSessionKeepCache();
  setEmailSessionKeepQueryForTests(defaultKeepQuery());
});

test("emailSessionStillValid keeps the current sid and later logins, drops older others", function () {
  const keep = { keepSid: KEEP_SID, revokedAtSec: 1_000 };
  assert.equal(emailSessionStillValid({ sid: KEEP_SID, iatSec: 100, keep: keep }), true);
  assert.equal(emailSessionStillValid({ sid: OTHER_SID, iatSec: 999, keep: keep }), false);
  assert.equal(emailSessionStillValid({ sid: OTHER_SID, iatSec: 1_000, keep: keep }), true);
  assert.equal(emailSessionStillValid({ sid: "", iatSec: 100, keep: keep }), false);
  assert.equal(emailSessionStillValid({ sid: OTHER_SID, iatSec: 100, keep: null }), true);
  assert.equal(emailSessionStillValid({ sid: "", iatSec: 100, keep: { keepSid: "", revokedAtSec: 1_000 } }), false);
  assert.equal(emailSessionStillValid({ sid: "", iatSec: 1_000, keep: { keepSid: "", revokedAtSec: 1_000 } }), true);
});

test("lookupEmailSessionKeep reads keepSid and revokedAtSec from the latest email_change", async function () {
  keepRows = [{ keep_sid: KEEP_SID, revoked_at_sec: "1700000000" }];
  const keep = await lookupEmailSessionKeep(USER_ID);
  assert.deepEqual(keep, { keepSid: KEEP_SID, revokedAtSec: 1700000000 });
  keepRows = [{ keep_sid: OTHER_SID, revoked_at_sec: "9" }];
  const cached = await lookupEmailSessionKeep(USER_ID);
  assert.deepEqual(cached, { keepSid: KEEP_SID, revokedAtSec: 1700000000 });
  clearEmailSessionKeepCache(USER_ID);
  const next = await lookupEmailSessionKeep(USER_ID);
  assert.deepEqual(next, { keepSid: OTHER_SID, revokedAtSec: 9 });
});

test("admin email change (actor ≠ entity) revokes the target's sessions; self-serve keeps the current sid", async function () {
  const src = readFileSync(new URL("./sessionEpoch.ts", import.meta.url), "utf8");
  const start = src.indexOf("async function queryEmailSessionKeep");
  assert.ok(start >= 0);
  const end = src.indexOf("const row = firstRow(rows);", start);
  const query = src.slice(start, end >= 0 ? end : start + 800);
  assert.match(query, /entity_id = \$\{userId\}::text/);
  assert.doesNotMatch(query, /actor_user_id/);

  const adminRow = {
    actor_user_id: ADMIN_ID,
    entity_id: USER_ID,
    keep_sid: "",
    revoked_at_sec: "1000",
  };
  setEmailSessionKeepQueryForTests(async function (userId) {
    return keepFromRow(adminRow.entity_id === userId ? adminRow : undefined);
  });
  const adminKeep = await lookupEmailSessionKeep(USER_ID);
  assert.deepEqual(adminKeep, { keepSid: "", revokedAtSec: 1000 });
  assert.equal(emailSessionStillValid({ sid: KEEP_SID, iatSec: 100, keep: adminKeep }), false);
  assert.equal(emailSessionStillValid({ sid: OTHER_SID, iatSec: 100, keep: adminKeep }), false);
  assert.equal(emailSessionStillValid({ sid: KEEP_SID, iatSec: 1000, keep: adminKeep }), true);

  setEmailSessionKeepQueryForTests(async function (userId) {
    return keepFromRow(
      adminRow.entity_id === userId && adminRow.actor_user_id === userId ? adminRow : undefined
    );
  });
  clearEmailSessionKeepCache(USER_ID);
  const missed = await lookupEmailSessionKeep(USER_ID);
  assert.equal(missed, null);
  assert.equal(emailSessionStillValid({ sid: KEEP_SID, iatSec: 100, keep: missed }), true);

  const selfRow = {
    actor_user_id: USER_ID,
    entity_id: USER_ID,
    keep_sid: KEEP_SID,
    revoked_at_sec: "900",
  };
  setEmailSessionKeepQueryForTests(async function (userId) {
    return keepFromRow(selfRow.entity_id === userId ? selfRow : undefined);
  });
  clearEmailSessionKeepCache(USER_ID);
  const selfKeep = await lookupEmailSessionKeep(USER_ID);
  assert.deepEqual(selfKeep, { keepSid: KEEP_SID, revokedAtSec: 900 });
  assert.equal(emailSessionStillValid({ sid: KEEP_SID, iatSec: 100, keep: selfKeep }), true);
  assert.equal(emailSessionStillValid({ sid: OTHER_SID, iatSec: 100, keep: selfKeep }), false);
});

test("sessionSidFromUnknown and revokedAtSecFromDate are uuid/unix-second helpers", function () {
  assert.equal(sessionSidFromUnknown(KEEP_SID), KEEP_SID);
  assert.equal(sessionSidFromUnknown("not-a-uuid"), "");
  assert.equal(sessionSidFromUnknown(null), "");
  assert.equal(
    revokedAtSecFromDate(new Date("2026-11-19T12:00:00.000Z")),
    Math.floor(Date.parse("2026-11-19T12:00:00.000Z") / 1000)
  );
  const src = readFileSync(new URL("./sessionEpoch.ts", import.meta.url), "utf8");
  assert.match(src, /email_session_keep/);
  assert.match(src, /after_json->>'keepSid'/);
  assert.match(src, /after_json->>'revokedAtSec'/);
  assert.doesNotMatch(src, /CREATE TABLE|ALTER TABLE/);
});
