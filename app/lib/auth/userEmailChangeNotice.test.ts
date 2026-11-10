import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";

const OLD_EMAIL = "pat@example.com";
const NEXT_EMAIL = "new@example.com";

const mailCalls: Record<string, unknown>[] = [];
let mailerOn = true;
let mailShouldFail = false;
const logs: unknown[][] = [];
const originalConsoleError = console.error;

mock.module(new URL("../briefing/mailer.ts", import.meta.url).href, {
  namedExports: {
    mailerConfigured: function () {
      return mailerOn;
    },
    sendBriefEmail: async function (opts: Record<string, unknown>) {
      mailCalls.push(opts);
      if (mailShouldFail) throw new Error("Resend request failed for " + OLD_EMAIL);
      return { id: "re_test_1" };
    },
  },
});

let composeUserEmailChangeNotice: typeof import("./userEmailChangeNotice").composeUserEmailChangeNotice;
let notifyOldAddressOfEmailChange: typeof import("./userEmailChangeNotice").notifyOldAddressOfEmailChange;

before(async function () {
  ({ composeUserEmailChangeNotice, notifyOldAddressOfEmailChange } = await import("./userEmailChangeNotice"));
});

afterEach(function () {
  mailCalls.length = 0;
  mailerOn = true;
  mailShouldFail = false;
  logs.length = 0;
  console.error = originalConsoleError;
});

test("composeUserEmailChangeNotice includes masked new address, time, and Not you?", function () {
  const at = new Date("2026-11-10T18:00:00.000Z");
  const mail = composeUserEmailChangeNotice({
    oldEmail: OLD_EMAIL,
    newEmail: NEXT_EMAIL,
    changedAt: at,
  });
  assert.ok(mail);
  assert.equal(mail && mail.to, OLD_EMAIL);
  assert.match(mail ? mail.subject : "", /changed/i);
  assert.equal(mail && mail.at, "2026-11-10T18:00:00.000Z");
  assert.match(mail ? mail.text : "", /n\*\*\*@example\.com/);
  assert.match(mail ? mail.text : "", /2026-11-10T18:00:00\.000Z/);
  assert.match(mail ? mail.text : "", /Not you\?/);
  assert.match(mail ? mail.html : "", /Not you\?/);
  assert.equal((mail ? mail.text : "").indexOf(NEXT_EMAIL), -1);
  assert.equal((mail ? mail.html : "").indexOf(NEXT_EMAIL), -1);
});

test("composeUserEmailChangeNotice for a clear still has time and Not you?", function () {
  const mail = composeUserEmailChangeNotice({
    oldEmail: OLD_EMAIL,
    newEmail: "",
    changedAt: new Date("2026-11-10T18:00:00.000Z"),
  });
  assert.ok(mail);
  assert.match(mail ? mail.subject : "", /cleared/i);
  assert.match(mail ? mail.text : "", /Not you\?/);
  assert.equal(mail && mail.cleared, true);
});

test("composeUserEmailChangeNotice is null when there is no old email", function () {
  assert.equal(composeUserEmailChangeNotice({ oldEmail: null, newEmail: NEXT_EMAIL }), null);
  assert.equal(composeUserEmailChangeNotice({ oldEmail: "  ", newEmail: NEXT_EMAIL }), null);
});

test("notifyOldAddressOfEmailChange is a no-op without an old email", async function () {
  const out = await notifyOldAddressOfEmailChange({ oldEmail: null, newEmail: NEXT_EMAIL });
  assert.deepEqual(out, { sent: false, skipped: "no_old_email" });
  assert.equal(mailCalls.length, 0);
});

test("notifyOldAddressOfEmailChange is a no-op when the mailer is unconfigured", async function () {
  mailerOn = false;
  const out = await notifyOldAddressOfEmailChange({ oldEmail: OLD_EMAIL, newEmail: NEXT_EMAIL });
  assert.deepEqual(out, { sent: false, skipped: "mailer_unconfigured" });
  assert.equal(mailCalls.length, 0);
});

test("notifyOldAddressOfEmailChange sends to the old address", async function () {
  const out = await notifyOldAddressOfEmailChange({ oldEmail: OLD_EMAIL, newEmail: NEXT_EMAIL });
  assert.deepEqual(out, { sent: true });
  assert.equal(mailCalls.length, 1);
  assert.deepEqual((mailCalls[0] as { to?: string[] }).to, [OLD_EMAIL]);
});

test("notifyOldAddressOfEmailChange send failure is swallowed and logs a mask", async function () {
  mailShouldFail = true;
  console.error = function (...args: unknown[]) {
    logs.push(args);
  };
  const out = await notifyOldAddressOfEmailChange({ oldEmail: OLD_EMAIL, newEmail: NEXT_EMAIL });
  assert.deepEqual(out, { sent: false, skipped: "send_failed" });
  const joined = logs
    .map(function (args) {
      return args.map(String).join(" ");
    })
    .join("\n");
  assert.match(joined, /old-address notice failed/);
  assert.equal(joined.indexOf(OLD_EMAIL), -1);
  assert.equal(joined.indexOf(NEXT_EMAIL), -1);
  assert.match(joined, /p\*\*\*@example\.com/);
  assert.match(joined, /\[redacted\]/);
});
