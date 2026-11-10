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
  assert.match(schema, /status IN \('sent', 'failed', 'rate_limited', 'reserved'\)/);
  assert.match(schema, /to_email_hash text,/);
  assert.match(schema, /ALTER COLUMN to_email_hash DROP NOT NULL/);
  assert.match(schema, /created_at timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(schema, /GRANT SELECT, INSERT, UPDATE ON public\.ask_mike_send_log TO authenticator/);
  assert.match(schema, /DROP CONSTRAINT IF EXISTS ask_mike_send_log_status_ck/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS/);
  assert.match(schema, /BEGIN;/);
  assert.match(schema, /COMMIT;/);
  assert.doesNotMatch(schema, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.ask_mike_send_log/);
  assert.doesNotMatch(schema, /\bnte_/i);
  assert.doesNotMatch(schema, /\bNTE_/);
  const alters = schema.match(/ALTER\s+TABLE/gi) || [];
  assert.equal(alters.length, 3);
  assert.match(schema, /ALTER TABLE public\.ask_mike_send_log DROP CONSTRAINT IF EXISTS ask_mike_send_log_status_ck/);
  assert.match(schema, /ALTER TABLE public\.ask_mike_send_log ADD CONSTRAINT ask_mike_send_log_status_ck/);
});

test("schema.sql revokes PUBLIC/anon/authenticated and grants authenticator", function () {
  assert.match(schema, /REVOKE ALL ON public\.ask_mike_send_log FROM PUBLIC/);
  assert.match(schema, /REVOKE ALL ON public\.ask_mike_send_log FROM anonymous/);
  assert.match(schema, /REVOKE ALL ON public\.ask_mike_send_log FROM authenticated/);
  assert.match(schema, /pg_roles WHERE rolname = 'anonymous'/);
  assert.match(schema, /pg_roles WHERE rolname = 'authenticated'/);
  assert.match(schema, /pg_roles WHERE rolname = 'authenticator'/);
  assert.match(schema, /GRANT SELECT, INSERT, UPDATE ON public\.ask_mike_send_log TO authenticator/);
  assert.doesNotMatch(schema, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.ask_mike_send_log/);
  assert.doesNotMatch(schema, /GRANT[\s\S]*DELETE ON public\.ask_mike_send_log/);
});

test("store probes only and never CREATE TABLE", function () {
  assert.match(store, /probeAskSendLogSchema/);
  assert.match(store, /pg_advisory_xact_lock/);
  assert.match(store, /status IN \('reserved', 'sent'\)/);
  assert.doesNotMatch(store, /CREATE TABLE IF NOT EXISTS/i);
  assert.doesNotMatch(store, /ALTER\s+TABLE/i);
  assert.doesNotMatch(store, /\bnte_/i);
});
