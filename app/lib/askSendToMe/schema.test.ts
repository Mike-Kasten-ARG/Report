import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(join(here, "schema.sql"), "utf8");
const store = readFileSync(join(here, "store.ts"), "utf8");

test("schema.sql is additive ask_mike_send_log only", function () {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.ask_mike_send_log/);
  assert.match(schema, /surface IN \('bi', 'crm', 'collections'\)/);
  assert.match(schema, /status IN \('sent', 'failed', 'rate_limited'\)/);
  assert.match(schema, /to_email_hash text NOT NULL/);
  assert.match(schema, /created_at timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(schema, /GRANT SELECT, INSERT ON public\.ask_mike_send_log TO authenticator/);
  assert.doesNotMatch(schema, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.ask_mike_send_log/);
  assert.doesNotMatch(schema, /ALTER\s+TABLE/i);
  assert.doesNotMatch(schema, /\bnte_/i);
  assert.doesNotMatch(schema, /\bNTE_/);
});

test("store probes only and never CREATE TABLE", function () {
  assert.match(store, /probeAskSendLogSchema/);
  assert.doesNotMatch(store, /CREATE TABLE IF NOT EXISTS/i);
  assert.doesNotMatch(store, /ALTER\s+TABLE/i);
  assert.doesNotMatch(store, /\bnte_/i);
});
