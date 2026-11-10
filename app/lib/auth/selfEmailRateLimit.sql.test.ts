import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { AUDIT_ACTIONS } from "../audit/actions";
import {
  SELF_EMAIL_CHANGE_RATE_MAX,
  SELF_EMAIL_CHANGE_RATE_WINDOW_MS,
  SELF_EMAIL_LOCK_NS,
  SELF_EMAIL_REAUTH_IP_MAX,
  SELF_EMAIL_REAUTH_USER_MAX,
  SELF_EMAIL_REAUTH_WINDOW_MS,
} from "./selfEmailRateLimit";
import { userEmailAuditPayload } from "./userEmail";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const TENANT_ID = "22222222-2222-2222-2222-222222222222";
const IP_HASH = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const SRC = join(process.cwd(), "app/lib/auth/selfEmailRateLimit.ts");
/** Neon HTTP 0.9.5 sends every bind as text (OID 25), never bool/int/uuid OIDs. */
const NEON_TEXT_OID = 25;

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

function liveCommitSql() {
  const src = readFileSync(SRC, "utf8");
  const match = src.match(/\/\* self_email_change_commit \*\/([\s\S]*?)`/);
  assert.ok(match, "commit must keep a neon tagged-template query");
  const exprs: string[] = [];
  const sql = match[1].replace(/\$\{([^}]+)\}/g, function (_all, expr: string) {
    exprs.push(String(expr).trim());
    return "$" + exprs.length;
  });
  assert.equal(/\$\{/.test(sql), false, "every bound parameter must be extracted");
  assert.equal(exprs[0], "passwordOk");
  assert.match(sql, /\$1::boolean AS ok/);
  return { sql: sql, exprs: exprs };
}

function liveLockSql() {
  const src = readFileSync(SRC, "utf8");
  const match = src.match(/sql`(SELECT pg_advisory_xact_lock\([^`]+\))`/);
  assert.ok(match, "commit txn must keep pg_advisory_xact_lock");
  let n = 0;
  const sql = match[1].replace(/\$\{[^}]+\}/g, function () {
    n += 1;
    return "$" + n;
  });
  assert.equal(/\$\{/.test(sql), false);
  assert.match(sql, /\$1::int/);
  assert.match(sql, /hashtext\(\$2::text\)/);
  return sql;
}

function neonText(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "object") return JSON.stringify(value);
  return value.toString();
}

function neonQuery(
  db: {
    query: (
      sql: string,
      params?: unknown[],
      options?: { paramTypes?: number[] }
    ) => Promise<{ rows: unknown[] }>;
  },
  sql: string,
  values: unknown[]
) {
  const params = values.map(neonText);
  const paramTypes = params.map(function () {
    return NEON_TEXT_OID;
  });
  return db.query(sql, params, { paramTypes: paramTypes });
}

function pgCode(err: unknown) {
  const row = err as { code?: unknown; message?: unknown };
  const code = String(row && row.code != null ? row.code : "");
  if (code) return code;
  const message = String(row && row.message != null ? row.message : err);
  const match = message.match(/\b(42883|42P08|42804|42P18)\b/);
  return match ? match[1] : "";
}

function pgTrue(value: unknown) {
  return value === true || value === "t" || value === "true" || value === "T";
}

function commitValues(opts: {
  passwordOk: boolean;
  nextEmail: string;
  username: string;
  reauthSince: string;
  ipHash: string;
  changeSince: string;
  changed: boolean;
  tenantId: string | null;
  summary: string;
  beforeJson: string;
  afterJson: string;
  failAfterJson: string;
}) {
  const { exprs } = liveCommitSql();
  const byExpr: Record<string, unknown> = {
    passwordOk: opts.passwordOk,
    "opts.nextEmail": opts.nextEmail,
    id: USER_ID,
    "SUCCESS_ACTIONS[0]": AUDIT_ACTIONS.USER_EMAIL_CHANGE,
    "SUCCESS_ACTIONS[1]": AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK,
    "AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED": AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED,
    reauthSince: opts.reauthSince,
    ipHash: opts.ipHash,
    "AUDIT_ACTIONS.USER_EMAIL_CHANGE": AUDIT_ACTIONS.USER_EMAIL_CHANGE,
    changeSince: opts.changeSince,
    SELF_EMAIL_REAUTH_USER_MAX: SELF_EMAIL_REAUTH_USER_MAX,
    SELF_EMAIL_REAUTH_IP_MAX: SELF_EMAIL_REAUTH_IP_MAX,
    changed: opts.changed,
    SELF_EMAIL_CHANGE_RATE_MAX: SELF_EMAIL_CHANGE_RATE_MAX,
    username: opts.username,
    failAfterJson: opts.failAfterJson,
    tenantId: opts.tenantId,
    summary: opts.summary,
    beforeJson: opts.beforeJson,
    afterJson: opts.afterJson,
    "AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK": AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK,
  };
  return exprs.map(function (expr) {
    assert.equal(Object.prototype.hasOwnProperty.call(byExpr, expr), true, "unmapped bind " + expr);
    return byExpr[expr];
  });
}

async function seedCommitSchema(db: { exec: (sql: string) => Promise<unknown> }) {
  await db.exec(`
    CREATE TABLE public.users (
      id uuid PRIMARY KEY,
      username text NOT NULL DEFAULT '',
      email text NULL
    );
    CREATE TABLE IF NOT EXISTS public.audit_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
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
    INSERT INTO public.users (id, username, email)
    VALUES ('${USER_ID}'::uuid, 'pat', 'pat@example.com');
  `);
}

let seedN = 0;
function seedUuid() {
  seedN += 1;
  return "00000000-0000-4000-8000-" + String(seedN).padStart(12, "0");
}

async function insertAudit(
  db: { query: (sql: string, params?: unknown[]) => Promise<unknown> },
  opts: { action: string; at: string; ipHash?: string; actorId?: string }
) {
  const actor = opts.actorId || USER_ID;
  await db.query(
    "INSERT INTO public.audit_events (id, actor_user_id, actor_username, action, entity_type, entity_id, after_json, created_at) VALUES ($1::uuid, $2::uuid, 'pat', $3::text, 'user', $2::text, $4::jsonb, $5::timestamptz)",
    [
      seedUuid(),
      actor,
      opts.action,
      opts.ipHash ? JSON.stringify({ ipHash: opts.ipHash }) : null,
      opts.at,
    ]
  );
}

function snapshot(nextEmail: string) {
  const snap = userEmailAuditPayload("pat@example.com", nextEmail);
  const username = "pat";
  const summary = snap.cleared ? "Cleared email for " + username : "Updated email for " + username;
  return {
    nextEmail: nextEmail,
    username: username,
    changed: snap.changed,
    summary: summary,
    beforeJson: JSON.stringify(snap.before),
    afterJson: JSON.stringify(snap.after),
    failAfterJson: JSON.stringify({ ipHash: IP_HASH }),
    tenantId: TENANT_ID,
  };
}

async function runCommitTxn(
  db: {
    transaction: (
      fn: (tx: {
        query: (
          sql: string,
          params?: unknown[],
          options?: { paramTypes?: number[] }
        ) => Promise<{ rows: unknown[] }>;
      }) => Promise<{ rows: unknown[] }>
    ) => Promise<{ rows: unknown[] }>;
  },
  values: unknown[]
) {
  const { sql } = liveCommitSql();
  const lockSql = liveLockSql();
  return db.transaction(async function (tx) {
    await neonQuery(tx, lockSql, [SELF_EMAIL_LOCK_NS, USER_ID]);
    return neonQuery(tx, sql, values);
  });
}

async function userEmail(db: { query: (sql: string) => Promise<{ rows: unknown[] }> }) {
  const rows = await db.query("SELECT email FROM public.users WHERE id = '" + USER_ID + "'::uuid");
  return (rows.rows[0] as { email?: unknown }).email;
}

async function auditActions(db: { query: (sql: string) => Promise<{ rows: unknown[] }> }) {
  const rows = await db.query(
    "SELECT action FROM public.audit_events ORDER BY created_at, action"
  );
  return rows.rows.map(function (row) {
    return String((row as { action?: unknown }).action || "");
  });
}

function assertNoTypeError(err: unknown) {
  const code = pgCode(err);
  assert.equal(
    code === "42883" || code === "42P08" || code === "42804" || code === "42P18",
    false,
    String((err as { message?: unknown }).message || err)
  );
  throw err;
}

test("PGlite: commit CTE with Neon HTTP text binds covers 401, 200, and both 429s", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  const now = new Date("2026-11-10T18:00:00.000Z");
  const reauthSince = new Date(now.getTime() - SELF_EMAIL_REAUTH_WINDOW_MS).toISOString();
  const changeSince = new Date(now.getTime() - SELF_EMAIL_CHANGE_RATE_WINDOW_MS).toISOString();
  const recent = new Date(now.getTime() - 2 * 60 * 1000).toISOString();
  const nextEmail = "new@example.com";
  const snap = snapshot(nextEmail);
  function values(passwordOk: boolean, ipHash: string) {
    return commitValues({
      passwordOk: passwordOk,
      nextEmail: nextEmail,
      username: snap.username,
      reauthSince: reauthSince,
      ipHash: ipHash,
      changeSince: changeSince,
      changed: snap.changed,
      tenantId: snap.tenantId,
      summary: snap.summary,
      beforeJson: snap.beforeJson,
      afterJson: snap.afterJson,
      failAfterJson: JSON.stringify({ ipHash: ipHash || null }),
    });
  }
  try {
    await seedCommitSchema(db);

    const fail401 = await runCommitTxn(db, values(false, "")).catch(assertNoTypeError);
    const row401 = fail401.rows[0] as {
      fail_id?: unknown;
      updated_id?: unknown;
      reauth_hit?: unknown;
      change_hit?: unknown;
    };
    assert.equal(row401.fail_id == null, false);
    assert.equal(row401.updated_id == null, true);
    assert.equal(pgTrue(row401.reauth_hit), false);
    assert.equal(pgTrue(row401.change_hit), false);
    assert.equal(await userEmail(db), "pat@example.com");
    assert.deepEqual(await auditActions(db), [AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED]);

    await db.exec("TRUNCATE public.audit_events");
    const ok200 = await runCommitTxn(db, values(true, "")).catch(assertNoTypeError);
    const row200 = ok200.rows[0] as {
      fail_id?: unknown;
      updated_id?: unknown;
      reauth_hit?: unknown;
      change_hit?: unknown;
    };
    assert.equal(row200.updated_id, USER_ID);
    assert.equal(row200.fail_id == null, true);
    assert.equal(pgTrue(row200.reauth_hit), false);
    assert.equal(pgTrue(row200.change_hit), false);
    assert.equal(await userEmail(db), nextEmail);
    const actions200 = await auditActions(db);
    assert.equal(actions200.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE) >= 0, true);
    assert.equal(actions200.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK) >= 0, true);
    assert.equal(actions200.indexOf(AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED) >= 0, false);

    await db.exec("TRUNCATE public.audit_events");
    await db.exec("UPDATE public.users SET email = 'pat@example.com'");
    for (let i = 0; i < SELF_EMAIL_REAUTH_USER_MAX; i++) {
      await insertAudit(db, { action: AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED, at: recent });
    }
    const hitUser = await runCommitTxn(db, values(true, "")).catch(assertNoTypeError);
    const rowUser = hitUser.rows[0] as {
      fail_id?: unknown;
      updated_id?: unknown;
      reauth_hit?: unknown;
      change_hit?: unknown;
    };
    assert.equal(pgTrue(rowUser.reauth_hit), true);
    assert.equal(rowUser.updated_id == null, true);
    assert.equal(rowUser.fail_id == null, true);
    assert.equal(await userEmail(db), "pat@example.com");
    assert.equal((await auditActions(db)).length, SELF_EMAIL_REAUTH_USER_MAX);

    await db.exec("TRUNCATE public.audit_events");
    const otherUser = "33333333-3333-3333-3333-333333333333";
    for (let i = 0; i < SELF_EMAIL_REAUTH_IP_MAX; i++) {
      await insertAudit(db, {
        action: AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED,
        at: recent,
        ipHash: IP_HASH,
        actorId: otherUser,
      });
    }
    const hitIp = await runCommitTxn(db, values(true, IP_HASH)).catch(assertNoTypeError);
    const rowIp = hitIp.rows[0] as {
      fail_id?: unknown;
      updated_id?: unknown;
      reauth_hit?: unknown;
    };
    assert.equal(pgTrue(rowIp.reauth_hit), true);
    assert.equal(rowIp.updated_id == null, true);
    assert.equal(rowIp.fail_id == null, true);
    assert.equal(await userEmail(db), "pat@example.com");

    await db.exec("TRUNCATE public.audit_events");
    for (let i = 0; i < SELF_EMAIL_CHANGE_RATE_MAX; i++) {
      await insertAudit(db, { action: AUDIT_ACTIONS.USER_EMAIL_CHANGE, at: recent });
    }
    const hitChange = await runCommitTxn(db, values(true, "")).catch(assertNoTypeError);
    const rowChange = hitChange.rows[0] as {
      fail_id?: unknown;
      updated_id?: unknown;
      change_hit?: unknown;
      reauth_hit?: unknown;
    };
    assert.equal(pgTrue(rowChange.change_hit), true);
    assert.equal(pgTrue(rowChange.reauth_hit), false);
    assert.equal(rowChange.updated_id == null, true);
    assert.equal(rowChange.fail_id == null, true);
    assert.equal(await userEmail(db), "pat@example.com");
    assert.deepEqual(await auditActions(db), [
      AUDIT_ACTIONS.USER_EMAIL_CHANGE,
      AUDIT_ACTIONS.USER_EMAIL_CHANGE,
      AUDIT_ACTIONS.USER_EMAIL_CHANGE,
    ]);
  } finally {
    await db.close();
  }
});

test("PGlite: dropping ::boolean from passwordOk is 42883 with Neon text binds", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  const now = new Date("2026-11-10T18:00:00.000Z");
  const snap = snapshot("new@example.com");
  const values = commitValues({
    passwordOk: false,
    nextEmail: "new@example.com",
    username: snap.username,
    reauthSince: new Date(now.getTime() - SELF_EMAIL_REAUTH_WINDOW_MS).toISOString(),
    ipHash: "",
    changeSince: new Date(now.getTime() - SELF_EMAIL_CHANGE_RATE_WINDOW_MS).toISOString(),
    changed: snap.changed,
    tenantId: snap.tenantId,
    summary: snap.summary,
    beforeJson: snap.beforeJson,
    afterJson: snap.afterJson,
    failAfterJson: JSON.stringify({ ipHash: null }),
  });
  try {
    await seedCommitSchema(db);
    const { sql } = liveCommitSql();
    assert.match(sql, /\$1::boolean AS ok/);
    const uncast = sql.replace("$1::boolean AS ok", "$1 AS ok");
    let code = "";
    try {
      await neonQuery(db, uncast, values);
    } catch (err) {
      code = pgCode(err);
    }
    assert.equal(code, "42883");
  } finally {
    await db.close();
  }
});
