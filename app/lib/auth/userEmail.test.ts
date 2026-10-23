import assert from "node:assert/strict";
import test from "node:test";
import {
  actorCanSetUserEmail,
  decideUserEmailWrite,
  isUserEmailError,
  maskUserEmail,
  normalizeUserEmail,
  storedUserEmail,
  UserEmailError,
} from "./userEmail";

const TENANT_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const TENANT_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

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

test("tenant admin cannot set email for a user outside its tenant", function () {
  assert.equal(
    actorCanSetUserEmail({
      actorIsMaster: false,
      actorTenantIds: [TENANT_A],
      targetTenantIds: [TENANT_B],
    }),
    false
  );
  assert.throws(
    function () {
      decideUserEmailWrite({
        actorIsMaster: false,
        actorTenantIds: [TENANT_A],
        targetTenantIds: [TENANT_B],
        email: "pat@example.com",
      });
    },
    function (err: unknown) {
      return err instanceof UserEmailError && err.status === 403 && err.message === "Forbidden";
    }
  );
});

test("Master may set any user email; tenant admin may set own-tenant", function () {
  assert.equal(
    decideUserEmailWrite({
      actorIsMaster: true,
      actorTenantIds: [TENANT_A],
      targetTenantIds: [TENANT_B],
      email: "  Pat@Example.com ",
    }),
    "pat@example.com"
  );
  assert.equal(
    decideUserEmailWrite({
      actorIsMaster: false,
      actorTenantIds: [TENANT_A],
      targetTenantIds: [TENANT_A],
      email: "pat@example.com",
    }),
    "pat@example.com"
  );
  assert.equal(
    decideUserEmailWrite({
      actorIsMaster: true,
      actorTenantIds: [],
      targetTenantIds: [],
      email: "  ",
    }),
    null
  );
});
