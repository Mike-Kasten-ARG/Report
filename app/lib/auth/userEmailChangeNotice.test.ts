import assert from "node:assert/strict";
import { before, mock, test } from "node:test";

const mailCalls: { to: string[]; subject: string; html: string; text: string }[] = [];
let mailerOn = true;
let mailShouldFail = false;

mock.module(new URL("../briefing/mailer.ts", import.meta.url).href, {
  namedExports: {
    mailerConfigured: function () {
      return mailerOn;
    },
    mailerFromAddress: function () {
      return "Ask Mike <noreply@example.com>";
    },
    sendBriefEmail: async function (opts: { to: string[]; subject: string; html: string; text: string }) {
      if (mailShouldFail) throw new Error("resend token re_live_secret leaked");
      mailCalls.push(opts);
      return { id: "re_test" };
    },
  },
});

let composeUserEmailChangeNotice: typeof import("./userEmailChangeNotice").composeUserEmailChangeNotice;
let notifyOldAddressOfEmailChange: typeof import("./userEmailChangeNotice").notifyOldAddressOfEmailChange;
let USER_EMAIL_CHANGE_NOTICE_SUBJECT_CHANGED: typeof import("./userEmailChangeNotice").USER_EMAIL_CHANGE_NOTICE_SUBJECT_CHANGED;

before(async function () {
  const mod = await import("./userEmailChangeNotice");
  composeUserEmailChangeNotice = mod.composeUserEmailChangeNotice;
  notifyOldAddressOfEmailChange = mod.notifyOldAddressOfEmailChange;
  USER_EMAIL_CHANGE_NOTICE_SUBJECT_CHANGED = mod.USER_EMAIL_CHANGE_NOTICE_SUBJECT_CHANGED;
});

const OLD_EMAIL = "pat@example.com";
const NEW_EMAIL = "new.user@example.com";

test("old-address notice masks the new address, includes time and not-you, and has no secrets", function () {
  const at = new Date("2026-11-18T16:00:00.000Z");
  const mail = composeUserEmailChangeNotice({
    oldEmail: OLD_EMAIL,
    newEmail: NEW_EMAIL,
    changedAt: at,
  });
  assert.ok(mail);
  assert.equal(mail!.to, OLD_EMAIL);
  assert.equal(mail!.subject, USER_EMAIL_CHANGE_NOTICE_SUBJECT_CHANGED);
  assert.equal(mail!.at, "2026-11-18T16:00:00.000Z");
  assert.equal(mail!.maskedNew, "n***@example.com");
  assert.match(mail!.text, /2026-11-18T16:00:00\.000Z UTC/);
  assert.match(mail!.text, /Not you\?/);
  assert.match(mail!.text, /n\*\*\*@example\.com/);
  assert.equal(mail!.text.indexOf(NEW_EMAIL), -1);
  assert.equal(mail!.html.indexOf(NEW_EMAIL), -1);
  assert.doesNotMatch(mail!.text, /token|secret|password|re_/i);
  assert.doesNotMatch(mail!.html, /token|secret|password|re_/i);
  assert.equal(composeUserEmailChangeNotice({ oldEmail: null, newEmail: NEW_EMAIL }), null);
});

test("notifyOldAddressOfEmailChange sends to the old address when mailer is configured", async function () {
  mailCalls.length = 0;
  mailerOn = true;
  mailShouldFail = false;
  const result = await notifyOldAddressOfEmailChange({
    oldEmail: OLD_EMAIL,
    newEmail: NEW_EMAIL,
    changedAt: new Date("2026-11-18T16:00:00.000Z"),
  });
  assert.deepEqual(result, { sent: true });
  assert.equal(mailCalls.length, 1);
  assert.deepEqual(mailCalls[0].to, [OLD_EMAIL]);
  assert.equal(mailCalls[0].text.indexOf(NEW_EMAIL), -1);
});

test("notifyOldAddressOfEmailChange is a no-op when mailer is not configured", async function () {
  mailCalls.length = 0;
  mailerOn = false;
  const logged: string[] = [];
  const original = console.warn;
  console.warn = function () {
    logged.push(Array.prototype.slice.call(arguments).join(" "));
  };
  try {
    const result = await notifyOldAddressOfEmailChange({
      oldEmail: OLD_EMAIL,
      newEmail: NEW_EMAIL,
    });
    assert.deepEqual(result, { sent: false, skipped: "mailer_unconfigured" });
    assert.equal(mailCalls.length, 0);
    const joined = logged.join(" ");
    assert.match(joined, /mailer unconfigured/);
    assert.match(joined, /p\*\*\*@example\.com/);
    assert.equal(joined.indexOf(OLD_EMAIL), -1);
    assert.equal(joined.indexOf(NEW_EMAIL), -1);
  } finally {
    console.warn = original;
  }
});

test("notifyOldAddressOfEmailChange send failure does not throw and redacts the log", async function () {
  mailCalls.length = 0;
  mailerOn = true;
  mailShouldFail = true;
  const logged: string[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments).join(" "));
  };
  try {
    const result = await notifyOldAddressOfEmailChange({
      oldEmail: OLD_EMAIL,
      newEmail: NEW_EMAIL,
    });
    assert.deepEqual(result, { sent: false, skipped: "send_failed" });
    assert.equal(mailCalls.length, 0);
    const joined = logged.join(" ");
    assert.equal(joined.indexOf("re_live_secret"), -1);
    assert.equal(joined.indexOf(OLD_EMAIL), -1);
    assert.equal(joined.indexOf(NEW_EMAIL), -1);
  } finally {
    console.error = original;
    mailShouldFail = false;
  }
});
