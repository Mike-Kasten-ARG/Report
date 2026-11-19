import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import {
  PROFILE_EMAIL_CONFIRM_HREF,
  SELF_EMAIL_CONFIRM_TTL_MS,
} from "./userEmail";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const NEW_EMAIL = "new@example.com";
const SECRET = "unit-test-email-confirm-secret";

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

let issueEmailConfirmToken: typeof import("./userEmailConfirm").issueEmailConfirmToken;
let parseEmailConfirmToken: typeof import("./userEmailConfirm").parseEmailConfirmToken;
let hashEmailConfirmToken: typeof import("./userEmailConfirm").hashEmailConfirmToken;
let composeUserEmailConfirmMail: typeof import("./userEmailConfirm").composeUserEmailConfirmMail;
let notifyNewAddressToConfirm: typeof import("./userEmailConfirm").notifyNewAddressToConfirm;
let emailConfirmMailerReady: typeof import("./userEmailConfirm").emailConfirmMailerReady;
let USER_EMAIL_CONFIRM_SUBJECT: typeof import("./userEmailConfirm").USER_EMAIL_CONFIRM_SUBJECT;

function withSecret(fn: () => void) {
  const prevAuth = process.env.AUTH_SECRET;
  const prevNext = process.env.NEXTAUTH_SECRET;
  process.env.AUTH_SECRET = SECRET;
  delete process.env.NEXTAUTH_SECRET;
  try {
    fn();
  } finally {
    if (prevAuth == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuth;
    if (prevNext == null) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = prevNext;
  }
}

before(async function () {
  const mod = await import("./userEmailConfirm");
  issueEmailConfirmToken = mod.issueEmailConfirmToken;
  parseEmailConfirmToken = mod.parseEmailConfirmToken;
  hashEmailConfirmToken = mod.hashEmailConfirmToken;
  composeUserEmailConfirmMail = mod.composeUserEmailConfirmMail;
  notifyNewAddressToConfirm = mod.notifyNewAddressToConfirm;
  emailConfirmMailerReady = mod.emailConfirmMailerReady;
  USER_EMAIL_CONFIRM_SUBJECT = mod.USER_EMAIL_CONFIRM_SUBJECT;
});

afterEach(function () {
  mailCalls.length = 0;
  mailerOn = true;
  mailShouldFail = false;
});

test("issued confirm token round-trips user, email, and expiry", function () {
  withSecret(function () {
    const now = new Date("2026-11-19T12:00:00.000Z");
    const issued = issueEmailConfirmToken({
      userId: USER_ID,
      email: "  New@Example.com ",
      now: now,
    });
    assert.ok(issued);
    assert.equal(issued!.expMs, now.getTime() + SELF_EMAIL_CONFIRM_TTL_MS);
    assert.equal(issued!.tokenHash, hashEmailConfirmToken(issued!.token));
    assert.notEqual(issued!.tokenHash, issued!.token);
    const claims = parseEmailConfirmToken(issued!.token, now);
    assert.ok(claims);
    assert.equal(claims!.userId, USER_ID);
    assert.equal(claims!.email, NEW_EMAIL);
    assert.equal(claims!.expMs, issued!.expMs);
  });
});

test("confirm token rejects a bad signature, expiry, and a missing secret", function () {
  withSecret(function () {
    const now = new Date("2026-11-19T12:00:00.000Z");
    const issued = issueEmailConfirmToken({ userId: USER_ID, email: NEW_EMAIL, now: now });
    assert.ok(issued);
    const tampered = issued!.token.slice(0, -2) + "aa";
    assert.equal(parseEmailConfirmToken(tampered, now), null);
    const expired = new Date(issued!.expMs + 1);
    assert.equal(parseEmailConfirmToken(issued!.token, expired), null);
  });
  const prevAuth = process.env.AUTH_SECRET;
  const prevNext = process.env.NEXTAUTH_SECRET;
  delete process.env.AUTH_SECRET;
  delete process.env.NEXTAUTH_SECRET;
  try {
    assert.equal(issueEmailConfirmToken({ userId: USER_ID, email: NEW_EMAIL }), null);
    assert.equal(parseEmailConfirmToken("abc.def"), null);
  } finally {
    if (prevAuth == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuth;
    if (prevNext == null) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = prevNext;
  }
});

test("confirm mail goes to the new address with a link and no secret", function () {
  withSecret(function () {
    const issued = issueEmailConfirmToken({ userId: USER_ID, email: NEW_EMAIL });
    assert.ok(issued);
    const mail = composeUserEmailConfirmMail({ newEmail: NEW_EMAIL, token: issued!.token });
    assert.ok(mail);
    assert.equal(mail!.to, NEW_EMAIL);
    assert.equal(mail!.subject, USER_EMAIL_CONFIRM_SUBJECT);
    assert.match(mail!.href, new RegExp(PROFILE_EMAIL_CONFIRM_HREF.replace("/", "\\/") + "\\?token="));
    assert.match(mail!.text, /Confirm this email address/);
    assert.equal(mail!.text.indexOf(issued!.token) >= 0, true);
    assert.equal(mail!.html.indexOf(SECRET), -1);
    assert.equal(mail!.text.indexOf(SECRET), -1);
    assert.doesNotMatch(mail!.text, /AUTH_SECRET|NEXTAUTH_SECRET|password/i);
    assert.doesNotMatch(mail!.html, /AUTH_SECRET|NEXTAUTH_SECRET|password/i);
  });
});

test("notifyNewAddressToConfirm sends, skips when unconfigured, and swallows send failure", async function () {
  withSecret(function () {});
  const prevAuth = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = SECRET;
  try {
    const issued = issueEmailConfirmToken({ userId: USER_ID, email: NEW_EMAIL });
    assert.ok(issued);
    mailerOn = true;
    const sent = await notifyNewAddressToConfirm({ newEmail: NEW_EMAIL, token: issued!.token });
    assert.deepEqual(sent, { sent: true });
    assert.equal(mailCalls.length, 1);
    assert.deepEqual(mailCalls[0].to, [NEW_EMAIL]);
    assert.equal(emailConfirmMailerReady(), true);

    mailCalls.length = 0;
    mailerOn = false;
    const skipped = await notifyNewAddressToConfirm({ newEmail: NEW_EMAIL, token: issued!.token });
    assert.deepEqual(skipped, { sent: false, skipped: "mailer_unconfigured" });
    assert.equal(mailCalls.length, 0);
    assert.equal(emailConfirmMailerReady(), false);

    mailerOn = true;
    mailShouldFail = true;
    const failed = await notifyNewAddressToConfirm({ newEmail: NEW_EMAIL, token: issued!.token });
    assert.deepEqual(failed, { sent: false, skipped: "send_failed" });
  } finally {
    if (prevAuth == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuth;
  }
});
