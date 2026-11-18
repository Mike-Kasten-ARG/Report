import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PUBLIC_SETUP_MESSAGE,
  curatedSetupCopy,
  logMaskedSetupError,
  maskedLogHint,
  publicStoredLastError,
  stripAppendedDriverText,
  thrownSetupError,
  todoSetupMessage,
} from "./setupHttpCopy";

const PREFIX =
  "TODO(backend): create public.user_theme_preferences as the database owner (see app/lib/theme/schema.sql), then GRANT SELECT/INSERT/UPDATE to the app role.";
const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT password=secret customerId amount required';

test("stripAppendedDriverText keeps only a known prefix", function () {
  const kept = stripAppendedDriverText(PREFIX + " " + SENTINEL, [PREFIX]);
  assert.equal(kept, PREFIX);
  assert.equal(kept.indexOf("zz_sentinel_c") < 0, true);
  assert.equal(kept.indexOf("customerId") < 0, true);
  assert.equal(curatedSetupCopy("permission denied for table x", [PREFIX]), null);
});

test("unknown TODO prefix does not keep appended driver text", function () {
  const other = "TODO(backend): something else. " + SENTINEL;
  const kept = stripAppendedDriverText(other, [PREFIX]);
  assert.equal(kept, PREFIX);
  assert.equal(kept.indexOf("zz_sentinel_c") < 0, true);
});

test("todoSetupMessage never appends driver text", function () {
  assert.equal(todoSetupMessage(SENTINEL, PREFIX), PREFIX);
  assert.equal(todoSetupMessage(PREFIX + " " + SENTINEL, PREFIX), PREFIX);
});

test("logMaskedSetupError keeps a relation hint and omits SQL and secrets", function () {
  const logged: string[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments).join(" "));
  };
  try {
    logMaskedSetupError("settings/theme", new Error(SENTINEL));
    assert.equal(logged.length, 1);
    assert.match(logged[0], /missing_relation:zz_sentinel_c/);
    assert.equal(logged[0].indexOf("SELECT") < 0, true);
    assert.equal(logged[0].indexOf("password") < 0, true);
    assert.equal(logged[0].indexOf("secret") < 0, true);
  } finally {
    console.error = original;
  }
});

test("timeouts and other non-setup errors are not logged as setup_error", function () {
  const timeout = new Error("canceling statement due to statement timeout");
  (timeout as Error & { code?: string }).code = "57014";
  assert.equal(maskedLogHint(timeout), "timeout");
  const timedOut = new Error("connect ETIMEDOUT");
  (timedOut as Error & { code?: string }).code = "ETIMEDOUT";
  assert.equal(maskedLogHint(timedOut), "timeout");
  const refused = new Error("connect ECONNREFUSED 127.0.0.1:5432");
  (refused as Error & { code?: string }).code = "ECONNREFUSED";
  assert.equal(maskedLogHint(refused), "connection");
  assert.equal(maskedLogHint(new Error("boom")), "error");
  const logged: string[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments).join(" "));
  };
  try {
    logMaskedSetupError("settings/theme", timeout);
    logMaskedSetupError("settings/theme", refused);
    assert.match(logged[0], /timeout/);
    assert.equal(logged[0].indexOf("setup_error") < 0, true);
    assert.match(logged[1], /connection/);
    assert.equal(logged.join(" ").indexOf("5432") < 0, true);
    assert.equal(logged.join(" ").indexOf("127.0.0.1") < 0, true);
  } finally {
    console.error = original;
  }
});

test("wrapped briefing setup throw keeps a permission_denied log hint", function () {
  const orig = new Error("permission denied for table morning_brief_settings");
  const wrapped = thrownSetupError(PREFIX, orig);
  assert.equal(wrapped.message.indexOf("TODO(backend)") === 0, true);
  assert.equal(wrapped.message.indexOf("permission denied") < 0, true);
  assert.equal(maskedLogHint(wrapped), "permission_denied:morning_brief_settings");
  const logged: string[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments).join(" "));
  };
  try {
    logMaskedSetupError("briefing/settings", wrapped);
    assert.match(logged[0], /permission_denied:morning_brief_settings/);
    assert.equal(logged[0].indexOf("postgres://") < 0, true);
    assert.equal(logged[0].indexOf("password") < 0, true);
  } finally {
    console.error = original;
  }
});

test("publicStoredLastError never returns seeded provider or SQL text", function () {
  const raw = 'Resend error: invalid API key postgres://user:secret@host/db relation "zz_sentinel_c" does not exist';
  const copy = "The last morning brief failed to send. Try again or check the recipient list.";
  const out = publicStoredLastError(raw, copy);
  assert.equal(out, copy);
  assert.equal(String(out).indexOf("Resend") < 0, true);
  assert.equal(String(out).indexOf("secret") < 0, true);
  assert.equal(publicStoredLastError("", copy), null);
  assert.equal(publicStoredLastError(null, copy), null);
});

test("setupHttpCopy is a keep-prefix helper, not a deny-list of phrases", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "setupHttpCopy.ts"), "utf8");
  assert.doesNotMatch(src, /DRIVER_TAIL/);
  assert.match(src, /curatedSetupCopy/);
  assert.equal(PUBLIC_SETUP_MESSAGE.indexOf("TODO(backend)") < 0, true);
});
