import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PUBLIC_SETUP_MESSAGE,
  curatedSetupCopy,
  logMaskedSetupError,
  stripAppendedDriverText,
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

test("setupHttpCopy is a keep-prefix helper, not a deny-list of phrases", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "setupHttpCopy.ts"), "utf8");
  assert.doesNotMatch(src, /DRIVER_TAIL/);
  assert.match(src, /curatedSetupCopy/);
  assert.equal(PUBLIC_SETUP_MESSAGE.indexOf("TODO(backend)") < 0, true);
});
