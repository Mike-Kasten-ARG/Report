import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { test } from "node:test";
import { hashSendToMeEmail } from "./hash";

const SAMPLE = "pat@example.com";
const INFO = "mcubed:ask-send-to-me:email-hash:v1";

function derivedEmailHash(secret: string, email: string) {
  const key = createHmac("sha256", secret).update(INFO, "utf8").digest();
  return createHmac("sha256", key).update(email, "utf8").digest("hex");
}

function withSecrets(secrets: { auth?: string | null; nextAuth?: string | null }, fn: () => void) {
  const prevAuth = process.env.AUTH_SECRET;
  const prevNext = process.env.NEXTAUTH_SECRET;
  try {
    if (secrets.auth == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = secrets.auth;
    if (secrets.nextAuth == null) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = secrets.nextAuth;
    fn();
  } finally {
    if (prevAuth == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuth;
    if (prevNext == null) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = prevNext;
  }
}

test("hashSendToMeEmail uses a derived HMAC key when AUTH_SECRET is set", function () {
  withSecrets({ auth: "  unit-test-auth-secret  ", nextAuth: null }, function () {
    const hash = hashSendToMeEmail("  Pat@Example.com ");
    const expected = derivedEmailHash("unit-test-auth-secret", SAMPLE);
    assert.equal(hash, expected);
    assert.equal(hash, hashSendToMeEmail(SAMPLE));
    assert.equal(hash && hash.length, 64);
    assert.match(String(hash), /^[0-9a-f]{64}$/);
    assert.equal(String(hash).indexOf(SAMPLE), -1);
    assert.notEqual(hash, createHash("sha256").update(SAMPLE, "utf8").digest("hex"));
    assert.notEqual(hash, createHmac("sha256", "unit-test-auth-secret").update(SAMPLE, "utf8").digest("hex"));
    assert.notEqual(hash, derivedEmailHash("  unit-test-auth-secret  ", SAMPLE));
  });
});

test("hashSendToMeEmail stores NULL when no server secret exists", function () {
  withSecrets({ auth: null, nextAuth: null }, function () {
    assert.equal(hashSendToMeEmail(SAMPLE), null);
    assert.equal(hashSendToMeEmail(""), null);
  });
});

test("hashSendToMeEmail falls back to trimmed NEXTAUTH_SECRET when AUTH_SECRET is empty", function () {
  withSecrets({ auth: "   ", nextAuth: "  unit-test-next-secret  " }, function () {
    const hash = hashSendToMeEmail(SAMPLE);
    assert.equal(hash, derivedEmailHash("unit-test-next-secret", SAMPLE));
    assert.notEqual(hash, derivedEmailHash("unit-test-next-secret  ", SAMPLE));
  });
});

test("hashSendToMeEmail never concatenates AUTH_SECRET and NEXTAUTH_SECRET", function () {
  withSecrets({ auth: "unit-test-auth-secret", nextAuth: "unit-test-next-secret" }, function () {
    const hash = hashSendToMeEmail(SAMPLE);
    assert.equal(hash, derivedEmailHash("unit-test-auth-secret", SAMPLE));
    assert.notEqual(hash, derivedEmailHash("unit-test-auth-secretunit-test-next-secret", SAMPLE));
    assert.notEqual(hash, derivedEmailHash("unit-test-next-secret", SAMPLE));
  });
});
