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
  PROFILE_HREF,
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_PASSWORD_REQUIRED,
  SELF_EMAIL_RECIPIENT_ERROR,
  selfEmailBodyHasForbiddenKey,
  storedUserEmail,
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

const SELF_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_ID = "22222222-2222-2222-2222-222222222222";

function selfWrite(email: unknown, extra?: Record<string, unknown>) {
  const body = Object.assign({ email: email }, extra || {});
  return decideSelfUserEmailWrite({
    sessionUserId: SELF_ID,
    forceDemo: false,
    email: email,
    body: body,
  });
}

test("self email write is allowed for the session user", function () {
  assert.equal(selfWrite("pat@example.com"), "pat@example.com");
  assert.equal(PROFILE_HREF, "/profile");
});

test("self email write rejects another user id in the body", function () {
  assert.equal(selfEmailBodyHasForbiddenKey({ email: "pat@example.com", userId: OTHER_ID }), true);
  assert.throws(
    function () {
      selfWrite("pat@example.com", { userId: OTHER_ID });
    },
    function (err: unknown) {
      return isUserEmailError(err) && err.status === 400 && err.message === SELF_EMAIL_RECIPIENT_ERROR;
    }
  );
  assert.throws(
    function () {
      selfWrite("pat@example.com", { target: OTHER_ID });
    },
    function (err: unknown) {
      return isUserEmailError(err) && err.status === 400 && err.message === SELF_EMAIL_RECIPIENT_ERROR;
    }
  );
});

test("self email write is 403 for demo and force_demo users", function () {
  assert.throws(
    function () {
      decideSelfUserEmailWrite({
        sessionUserId: SELF_ID,
        forceDemo: true,
        email: "pat@example.com",
        body: { email: "pat@example.com" },
      });
    },
    function (err: unknown) {
      return err instanceof UserEmailError && err.status === 403 && err.message === "Forbidden";
    }
  );
  assert.throws(
    function () {
      decideSelfUserEmailWrite({
        sessionUserId: SELF_ID,
        force_demo: true,
        email: "pat@example.com",
        body: { email: "pat@example.com" },
      });
    },
    function (err: unknown) {
      return err instanceof UserEmailError && err.status === 403 && err.message === "Forbidden";
    }
  );
  assert.throws(
    function () {
      decideSelfUserEmailWrite({
        sessionUserId: SELF_ID,
        username: "Demo",
        email: "pat@example.com",
        body: { email: "pat@example.com" },
      });
    },
    function (err: unknown) {
      return err instanceof UserEmailError && err.status === 403 && err.message === "Forbidden";
    }
  );
});

test("self email write rejects extra recipient fields with 400", function () {
  const extras = [{ to: "other@example.com" }, { cc: "cc@example.com" }, { bcc: "bcc@example.com" }, { recipients: ["a@b.com"] }];
  for (let i = 0; i < extras.length; i++) {
    assert.throws(
      function () {
        selfWrite("pat@example.com", extras[i]);
      },
      function (err: unknown) {
        return isUserEmailError(err) && err.status === 400 && err.message === SELF_EMAIL_RECIPIENT_ERROR;
      },
      "expected 400 for " + JSON.stringify(extras[i])
    );
  }
});

test("self email write normalizes trim+lowercase and clears blank", function () {
  assert.equal(selfWrite("  Pat@Example.com "), "pat@example.com");
  assert.equal(selfWrite("   "), null);
  assert.equal(selfWrite(""), null);
  assert.equal(selfWrite(null), null);
});

test("currentPasswordFromBody reads password and does not treat email as the secret", function () {
  assert.equal(SELF_EMAIL_PASSWORD_REQUIRED, "Current password is required");
  assert.equal(SELF_EMAIL_PASSWORD_INCORRECT, "Current password is incorrect");
  assert.equal(currentPasswordFromBody({ email: "pat@example.com", password: "secret" }), "secret");
  assert.equal(currentPasswordFromBody({ email: "pat@example.com" }), "");
  assert.equal(currentPasswordFromBody({ email: "pat@example.com", password: "" }), "");
  assert.equal(currentPasswordFromBody({ email: "pat@example.com", password: 1 }), "");
  assert.equal(currentPasswordFromBody(null), "");
  assert.equal(selfEmailBodyHasForbiddenKey({ email: "pat@example.com", password: "secret" }), false);
});
