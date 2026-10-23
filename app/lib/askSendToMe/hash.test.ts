import assert from "node:assert/strict";
import { test } from "node:test";
import { hashSendToMeEmail } from "./hash";

const SAMPLE = "pat@example.com";

test("hashSendToMeEmail is stable SHA-256 hex and never returns plaintext", function () {
  const hash = hashSendToMeEmail("  Pat@Example.com ");
  assert.equal(hash, hashSendToMeEmail(SAMPLE));
  assert.equal(hash.length, 64);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash.indexOf(SAMPLE), -1);
  assert.equal(hashSendToMeEmail(""), "");
});
