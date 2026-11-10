import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { AUDIT_ACTIONS } from "../audit/actions";
import {
  SELF_EMAIL_REAUTH_IP_MAX,
  SELF_EMAIL_REAUTH_USER_MAX,
  SELF_EMAIL_REAUTH_WINDOW_MS,
} from "./selfEmailRateLimit";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const SRC = join(process.cwd(), "app/lib/auth/selfEmailRateLimit.ts");

function livePrecheckSql() {
  const src = readFileSync(SRC, "utf8");
  const match = src.match(/\/\* self_email_reauth_precheck \*\/([\s\S]*?)`;/);
  assert.ok(match, "precheck must keep a neon tagged-template query");
  let n = 0;
  const sql = match[1].replace(/\$\{[^}]+\}/g, function () {
    n += 1;
    return "$" + n;
  });
  assert.equal(/\$\{/.test(sql), false, "every bound parameter must be extracted");
  assert.match(sql, /\$1::uuid/);
  assert.match(sql, /created_at > COALESCE\(\(SELECT t FROM last_ok\), '-infinity'::timestamptz\)/);
  assert.match(sql, /created_at >= \$8::timestamptz/);
  assert.match(sql, />= \$13::int/);
  assert.match(sql, />= \$14::int/);
  return sql;
}

async function seedAudit(db: { exec: (sql: string) => Promise<unknown> }) {
  await db.exec(`
    CREATE TABLE public.audit_events (
      id uuid PRIMARY KEY,
      tenant_id uuid NULL,
      actor_user_id uuid NULL,
      actor_username text NOT NULL DEFAULT '',
      action text NOT NULL,
      entity_type text NOT NULL DEFAULT '',
      entity_id text NULL,
      summary text NOT NULL DEFAULT '',
      before_json jsonb NULL,
      after_json jsonb NULL,
      ip text NULL,
      user_agent text NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

function params(sinceIso: string) {
  return [
    USER_ID,
    USER_ID,
    AUDIT_ACTIONS.USER_EMAIL_CHANGE,
    AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK,
    USER_ID,
    USER_ID,
    AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED,
    sinceIso,
    "",
    AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED,
    "",
    sinceIso,
    SELF_EMAIL_REAUTH_USER_MAX,
    SELF_EMAIL_REAUTH_IP_MAX,
  ];
}

test("PGlite: failures before reauth_ok are not counted; failures after it are", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await seedAudit(db);
    const sql = livePrecheckSql();
    const now = new Date("2026-11-10T18:00:00.000Z");
    const since = new Date(now.getTime() - SELF_EMAIL_REAUTH_WINDOW_MS).toISOString();
    const beforeOk = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
    const okAt = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
    const afterOk = new Date(now.getTime() - 2 * 60 * 1000).toISOString();

    const failSql =
      "INSERT INTO public.audit_events (id, actor_user_id, actor_username, action, entity_type, entity_id, created_at) VALUES ($1::uuid, $2::uuid, 'pat', $3::text, 'user', $2::text, $4::timestamptz)";
    for (let i = 0; i < 5; i++) {
      await db.query(failSql, [
        "00000000-0000-0000-0000-00000000000" + i,
        USER_ID,
        AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED,
        beforeOk,
      ]);
    }
    await db.query(
      "INSERT INTO public.audit_events (id, actor_user_id, actor_username, action, entity_type, entity_id, created_at) VALUES ($1::uuid, $2::uuid, 'pat', $3::text, 'user', $2::text, $4::timestamptz)",
      [
        "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        USER_ID,
        AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK,
        okAt,
      ]
    );

    const reset = await db.query(sql, params(since));
    const resetRow = reset.rows[0] as { user_n?: unknown; limited?: unknown };
    assert.equal(Number(resetRow.user_n), 0);
    assert.equal(resetRow.limited === true || resetRow.limited === "t", false);

    for (let i = 0; i < 5; i++) {
      await db.query(failSql, [
        "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb" + i,
        USER_ID,
        AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED,
        afterOk,
      ]);
    }
    const locked = await db.query(sql, params(since));
    const lockedRow = locked.rows[0] as { user_n?: unknown; limited?: unknown };
    assert.equal(Number(lockedRow.user_n), 5);
    assert.equal(lockedRow.limited === true || lockedRow.limited === "t" || lockedRow.limited === "true", true);
  } finally {
    await db.close();
  }
});
