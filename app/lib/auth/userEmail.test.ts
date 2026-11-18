import assert from "node:assert/strict";
import test from "node:test";
import {
  adminUserEmailFieldError,
  currentPasswordFromBody,
  decideSelfUserEmailWrite,
  decideUserEmailWrite,
  INVALID_EMAIL_FIELD_ERROR,
  isUserEmailError,
  maskUserEmail,
  normalizeUserEmail,
  SELF_EMAIL_PASSWORD_REQUIRED,
  SELF_EMAIL_RECIPIENT_ERROR,
  storedUserEmail,
  USER_EMAIL_IN_USE,
  USER_EMAIL_MAX,
  userEmailAuditPayload,
  UserEmailError,
} from "./userEmail";

test("normalizeUserEmail trims, lowercases, and treats blank as null", function () {
  assert.equal(normalizeUserEmail("  Pat@Example.com "), "pat@example.com");
  assert.equal(normalizeUserEmail("\tUSER@example.com\n"), "user@example.com");
  assert.equal(normalizeUserEmail(""), null);
  assert.equal(normalizeUserEmail("   "), null);
  assert.equal(normalizeUserEmail(null), null);
  assert.equal(normalizeUserEmail(undefined), null);
});

test("normalizeUserEmail rejects invalid addresses with 400", function () {
  const bad = ["not-an-email", "missing-at.example.com", "a@", "@example.com", "a@b", "pat example@x.com"];
  for (let i = 0; i < bad.length; i++) {
    assert.throws(
      function () {
        normalizeUserEmail(bad[i]);
      },
      function (err: unknown) {
        return isUserEmailError(err) && err.status === 400 && err.message === "Invalid email";
      },
      "expected 400 for " + bad[i]
    );
  }
});

test("normalizeUserEmail rejects addresses longer than 254 characters", function () {
  const atDomain = "@example.com";
  const tooLong = "a".repeat(USER_EMAIL_MAX - atDomain.length + 1) + atDomain;
  const justFits = "a".repeat(USER_EMAIL_MAX - atDomain.length) + atDomain;
  assert.equal(tooLong.length, USER_EMAIL_MAX + 1);
  assert.equal(justFits.length, USER_EMAIL_MAX);
  assert.throws(
    function () {
      normalizeUserEmail(tooLong);
    },
    function (err: unknown) {
      return isUserEmailError(err) && err.status === 400 && err.message === "Invalid email";
    }
  );
  assert.equal(normalizeUserEmail(justFits), justFits);
});

test("storedUserEmail does not throw on odd stored values", function () {
  assert.equal(storedUserEmail("  Pat@Example.com "), "pat@example.com");
  assert.equal(storedUserEmail("not-an-email"), "not-an-email");
  assert.equal(storedUserEmail(""), null);
});

test("maskUserEmail never returns the full address", function () {
  assert.equal(maskUserEmail("pat@example.com"), "p***@example.com");
  assert.equal(maskUserEmail("  A@Example.com "), "a***@example.com");
  assert.equal(maskUserEmail(""), null);
  assert.equal(maskUserEmail(null), null);
  const masked = maskUserEmail("qa.user@example.com");
  assert.equal(masked, "q***@example.com");
  assert.ok(masked && masked.indexOf("qa.user@example.com") < 0);
});

test("userEmailAuditPayload records changed/cleared and never the full address", function () {
  const full = "pat@example.com";
  const changed = userEmailAuditPayload(null, full);
  assert.equal(changed.changed, true);
  assert.equal(changed.cleared, false);
  assert.deepEqual(changed.before, { hasEmail: false, maskedEmail: null });
  assert.deepEqual(changed.after, { hasEmail: true, maskedEmail: "p***@example.com", cleared: false, changed: true });
  assert.equal(JSON.stringify(changed).indexOf(full), -1);

  const cleared = userEmailAuditPayload(full, "");
  assert.equal(cleared.changed, true);
  assert.equal(cleared.cleared, true);
  assert.equal(cleared.after.cleared, true);
  assert.equal(JSON.stringify(cleared).indexOf(full), -1);

  const same = userEmailAuditPayload(full, "  PAT@EXAMPLE.COM ");
  assert.equal(same.changed, false);
  assert.equal(same.cleared, false);
});

test("invalid-email API errors map to the inline field copy", function () {
  assert.equal(adminUserEmailFieldError("Invalid email"), INVALID_EMAIL_FIELD_ERROR);
  assert.equal(adminUserEmailFieldError("invalid email"), INVALID_EMAIL_FIELD_ERROR);
  assert.equal(adminUserEmailFieldError("Forbidden"), null);
  assert.equal(adminUserEmailFieldError("Username already exists"), null);
});

test("self-serve writes allow the session user and reject a target override", function () {
  const sessionUserId = "11111111-1111-1111-1111-111111111111";
  assert.equal(
    decideSelfUserEmailWrite({
      sessionUserId: sessionUserId,
      email: "  Pat@Example.com ",
      body: { email: "  Pat@Example.com ", password: "secret" },
    }),
    "pat@example.com"
  );
  assert.equal(
    decideSelfUserEmailWrite({
      sessionUserId: sessionUserId,
      email: "  ",
      body: { email: "", password: "secret" },
    }),
    null
  );
  assert.throws(
    function () {
      decideSelfUserEmailWrite({
        sessionUserId: sessionUserId,
        email: "pat@example.com",
        body: { email: "pat@example.com", to: "other@example.com" },
      });
    },
    function (err: unknown) {
      return isUserEmailError(err) && err.status === 400 && err.message === SELF_EMAIL_RECIPIENT_ERROR;
    }
  );
  assert.throws(
    function () {
      decideSelfUserEmailWrite({
        sessionUserId: sessionUserId,
        forceDemo: true,
        username: "Demo",
        email: "pat@example.com",
        body: { email: "pat@example.com" },
      });
    },
    function (err: unknown) {
      return err instanceof UserEmailError && err.status === 403 && err.message === "Forbidden";
    }
  );
  assert.equal(currentPasswordFromBody({ email: "a@b.co", password: "ab c" }), "ab c");
  assert.equal(currentPasswordFromBody({ email: "a@b.co" }), "");
  assert.equal(SELF_EMAIL_PASSWORD_REQUIRED, "Current password is required");
});

test("email writes are Master-only", function () {
  assert.equal(
    decideUserEmailWrite({ actorIsMaster: true, email: "  Pat@Example.com " }),
    "pat@example.com"
  );
  assert.equal(decideUserEmailWrite({ actorIsMaster: true, email: "  " }), null);
  assert.throws(
    function () {
      decideUserEmailWrite({ actorIsMaster: false, email: "pat@example.com" });
    },
    function (err: unknown) {
      return err instanceof UserEmailError && err.status === 403 && err.message === "Forbidden";
    }
  );
});

test("UserEmailError 409 collision copy does not confirm the other account", function () {
  const err = new UserEmailError(409, USER_EMAIL_IN_USE);
  assert.equal(isUserEmailError(err), true);
  assert.equal(err.status, 409);
  assert.equal(err.message, "That email can't be used. Choose a different email.");
});
