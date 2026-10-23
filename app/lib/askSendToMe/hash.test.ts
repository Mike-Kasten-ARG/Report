import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { test } from "node:test";
import { hashSendToMeEmail } from "./hash";

const SAMPLE = "pat@example.com";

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

test("hashSendToMeEmail uses HMAC-SHA256 when AUTH_SECRET is set", function () {
  withSecrets({ auth: "unit-test-auth-secret", nextAuth: null }, function () {
    const hash = hashSendToMeEmail("  Pat@Example.com ");
    const expected = createHmac("sha256", "unit-test-auth-secret").update(SAMPLE, "utf8").digest("hex");
    assert.equal(hash, expected);
    assert.equal(hash, hashSendToMeEmail(SAMPLE));
    assert.equal(hash.length, 64);
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.equal(hash.indexOf(SAMPLE), -1);
    assert.notEqual(hash, createHash("sha256").update(SAMPLE, "utf8").digest("hex"));
  });
});

test("hashSendToMeEmail falls back to SHA-256 when no server secret exists", function () {
  withSecrets({ auth: null, nextAuth: null }, function () {
    const hash = hashSendToMeEmail(SAMPLE);
    const expected = createHash("sha256").update(SAMPLE, "utf8").digest("hex");
    assert.equal(hash, expected);
    assert.equal(hashSendToMeEmail(""), "");
  });
});
