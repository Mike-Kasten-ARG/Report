/**
 * Rate-limit race: 10 concurrent reserves must produce at most 5 reserved/sent
 * rows. The in-memory SQL yields between count and insert so a missing lock
 * would over-admit. Live Postgres runs only when MCUBED_AR_TEST_DATABASE_URL
 * is set (never DATABASE_URL / prod).
 */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ASK_SEND_LOCK_NS,
  finalizeAskSendLog,
  reserveAskSendSlot,
  resetAskSendLogProbeForTests,
  setAskSendSqlForTests,
} from "./store";
import { ASK_SEND_RATE_WINDOW_MAX } from "./types";

const here = dirname(fileURLToPath(import.meta.url));
const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
const liveUrl = String(process.env.MCUBED_AR_TEST_DATABASE_URL || "").trim();

function stripSqlLineComments(text: string) {
  return text
    .split("\n")
    .map(function (line) {
      const idx = line.indexOf("--");
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join("\n");
}

/** Split on ';' without cutting dollar-quoted bodies (DO $$ ... $$). */
function splitSqlStatements(text: string) {
  const out: string[] = [];
  let buf = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "$") {
      const tagMatch = text.slice(i).match(/^\$[A-Za-z0-9_]*\$/);
      if (tagMatch) {
        const tag = tagMatch[0];
        const close = text.indexOf(tag, i + tag.length);
        if (close < 0) {
          buf += text.slice(i);
          break;
        }
        buf += text.slice(i, close + tag.length);
        i = close + tag.length;
        continue;
      }
    }
    if (text[i] === ";") {
      const trimmed = buf.trim();
      if (trimmed) out.push(trimmed);
      buf = "";
      i += 1;
      continue;
    }
    buf += text[i];
    i += 1;
  }
  const trimmed = buf.trim();
  if (trimmed) out.push(trimmed);
  return out;
}

type MemoryRow = {
  id: string;
  user_id: string;
  tenant_id: string | null;
  surface: string;
  scope_key: string;
  turn_count: number;
  to_email_hash: string;
  resend_id: string | null;
  status: string;
  created_at: string;
};

function queryText(strings: TemplateStringsArray, values: unknown[]) {
  let text = String(strings[0] || "");
  for (let i = 0; i < values.length; i++) text += "$" + (i + 1) + String(strings[i + 1] || "");
  return text.replace(/\s+/g, " ");
}

function createMemoryAskSendSql() {
  const rows: MemoryRow[] = [];
  const lockTails = new Map<string, Promise<void>>();

  function withUserLock(userId: string, fn: () => Promise<unknown[][]>) {
    const prev = lockTails.get(userId) || Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>(function (resolve) {
      release = resolve;
    });
    lockTails.set(userId, prev.then(function () {
      return mine;
    }));
    return prev.then(async function () {
      await Promise.resolve();
      try {
        return await fn();
      } finally {
        release();
      }
    });
  }

  function execute(text: string, values: unknown[]): unknown[] {
    if (text.indexOf("SELECT 1 FROM public.ask_mike_send_log LIMIT 0") >= 0) return [];
    if (text.indexOf("pg_advisory_xact_lock") >= 0) return [{}];
    if (text.indexOf("WITH counted") >= 0) {
      const windowSince = Date.parse(String(values[0]));
      const daySince = Date.parse(String(values[1]));
      const userId = String(values[2]);
      let windowN = 0;
      let dayN = 0;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (row.user_id !== userId) continue;
        if (row.status !== "reserved" && row.status !== "sent") continue;
        const at = Date.parse(row.created_at);
        if (at >= windowSince) windowN += 1;
        if (at >= daySince) dayN += 1;
      }
      const windowMax = Number(values[11]);
      const dayMax = Number(values[12]);
      if (windowN >= windowMax || dayN >= dayMax) return [];
      const id = String(values[3]);
      rows.push({
        id: id,
        user_id: String(values[4]),
        tenant_id: values[5] == null ? null : String(values[5]),
        surface: String(values[6]),
        scope_key: String(values[7]),
        turn_count: Number(values[8]),
        to_email_hash: String(values[9]),
        resend_id: null,
        status: "reserved",
        created_at: String(values[10]),
      });
      return [{ id: id }];
    }
    if (text.indexOf("UPDATE public.ask_mike_send_log") >= 0) {
      const status = String(values[0]);
      const resendId = values[1] == null ? null : String(values[1]);
      const id = String(values[2]);
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].id === id && rows[i].status === "reserved") {
          rows[i].status = status;
          rows[i].resend_id = resendId;
        }
      }
      return [];
    }
    return [];
  }

  const sql: any = function (strings: TemplateStringsArray, ...values: unknown[]) {
    const text = queryText(strings, values);
    const payload = { text: text, values: values };
    return Object.assign(
      Promise.resolve().then(function () {
        if (text.indexOf("WITH counted") >= 0 || text.indexOf("pg_advisory_xact_lock") >= 0) {
          return [];
        }
        return execute(text, values);
      }),
      payload
    );
  };
  sql.transaction = async function (queries: { text: string; values: unknown[] }[]) {
    const lockText = String(queries[0] && queries[0].text ? queries[0].text : "");
    const lockValues = queries[0] && queries[0].values ? queries[0].values : [];
    const userId = lockText.indexOf("pg_advisory_xact_lock") >= 0 ? String(lockValues[1] || "") : "";
    const run = async function () {
      const counted = queries.find(function (q) {
        return String(q.text || "").indexOf("WITH counted") >= 0;
      });
      if (counted) {
        const windowSince = Date.parse(String(counted.values[0]));
        const daySince = Date.parse(String(counted.values[1]));
        const uid = String(counted.values[2]);
        let windowN = 0;
        let dayN = 0;
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (row.user_id !== uid) continue;
          if (row.status !== "reserved" && row.status !== "sent") continue;
          const at = Date.parse(row.created_at);
          if (at >= windowSince) windowN += 1;
          if (at >= daySince) dayN += 1;
        }
        await Promise.resolve();
        const windowMax = Number(counted.values[11]);
        const dayMax = Number(counted.values[12]);
        if (windowN >= windowMax || dayN >= dayMax) return [[{}], []];
        const id = String(counted.values[3]);
        rows.push({
          id: id,
          user_id: String(counted.values[4]),
          tenant_id: counted.values[5] == null ? null : String(counted.values[5]),
          surface: String(counted.values[6]),
          scope_key: String(counted.values[7]),
          turn_count: Number(counted.values[8]),
          to_email_hash: String(counted.values[9]),
          resend_id: null,
          status: "reserved",
          created_at: String(counted.values[10]),
        });
        return [[{}], [{ id: id }]];
      }
      const out: unknown[][] = [];
      for (let i = 0; i < queries.length; i++) {
        out.push(execute(queries[i].text, queries[i].values));
      }
      return out;
    };
    if (!userId) return run();
    return withUserLock(userId, run);
  };
  sql.rows = rows;
  return sql;
}

async function reserveTen(userId: string) {
  const jobs = [];
  for (let i = 0; i < 10; i++) {
    jobs.push(
      reserveAskSendSlot({
        userId: userId,
        tenantId: null,
        surface: "bi",
        scopeKey: "tenants:cpg|lock:|rep:",
        turnCount: 2,
        toEmailHash: "abc",
      })
    );
  }
  return Promise.all(jobs);
}

afterEach(function () {
  setAskSendSqlForTests(null);
  resetAskSendLogProbeForTests();
});

test("10 concurrent reserves produce at most 5 reserved rows", async function () {
  const sql = createMemoryAskSendSql();
  setAskSendSqlForTests(sql);
  resetAskSendLogProbeForTests();
  const results = await reserveTen("user-race");
  const ok = results.filter(function (row) {
    return row.ok;
  });
  const denied = results.filter(function (row) {
    return !row.ok;
  });
  assert.equal(ok.length, ASK_SEND_RATE_WINDOW_MAX);
  assert.equal(denied.length, 10 - ASK_SEND_RATE_WINDOW_MAX);
  assert.equal(sql.rows.length, ASK_SEND_RATE_WINDOW_MAX);
  assert.ok(
    sql.rows.every(function (row: MemoryRow) {
      return row.status === "reserved" && row.user_id === "user-race";
    })
  );
  await finalizeAskSendLog({ id: ok[0].ok ? ok[0].id : "", status: "sent", resendId: "re_1" });
  assert.equal(sql.rows.filter(function (row: MemoryRow) {
    return row.status === "sent";
  }).length, 1);
  assert.equal(ASK_SEND_LOCK_NS, 872011);
});

test("failed and rate_limited rows do not consume the window", async function () {
  const sql = createMemoryAskSendSql();
  setAskSendSqlForTests(sql);
  resetAskSendLogProbeForTests();
  const now = new Date().toISOString();
  sql.rows.push(
    {
      id: "11111111-1111-1111-1111-111111111111",
      user_id: "user-skip",
      tenant_id: null,
      surface: "bi",
      scope_key: "",
      turn_count: 1,
      to_email_hash: "x",
      resend_id: null,
      status: "failed",
      created_at: now,
    },
    {
      id: "22222222-2222-2222-2222-222222222222",
      user_id: "user-skip",
      tenant_id: null,
      surface: "bi",
      scope_key: "",
      turn_count: 1,
      to_email_hash: "x",
      resend_id: null,
      status: "rate_limited",
      created_at: now,
    }
  );
  const first = await reserveAskSendSlot({
    userId: "user-skip",
    surface: "bi",
    scopeKey: "",
    turnCount: 1,
    toEmailHash: "x",
  });
  assert.equal(first.ok, true);
  assert.equal(sql.rows.filter(function (row: MemoryRow) {
    return row.status === "reserved";
  }).length, 1);
});

test("live schema apply keeps dollar-quoted DO blocks as one statement", function () {
  const chunks = splitSqlStatements(stripSqlLineComments(schemaSql));
  const doChunks = chunks.filter(function (chunk) {
    return /^DO\s+\$\$/i.test(chunk);
  });
  assert.equal(doChunks.length, 3);
  for (let i = 0; i < doChunks.length; i++) {
    assert.match(doChunks[i], /\$\$[\s\S]*END\s*\$\$/);
    assert.match(doChunks[i], /pg_roles WHERE rolname = /);
    assert.match(doChunks[i], /;/);
  }
  assert.ok(chunks.some(function (chunk) {
    return chunk === "REVOKE ALL ON public.ask_mike_send_log FROM PUBLIC";
  }));
});

test(
  "live pg: 10 concurrent reserves produce at most 5 sends",
  { skip: !liveUrl },
  async function () {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(liveUrl) as any;
    setAskSendSqlForTests(sql);
    resetAskSendLogProbeForTests();
    const chunks = splitSqlStatements(stripSqlLineComments(schemaSql));
    function runSql(text: string, params?: unknown[]) {
      return typeof sql.query === "function" ? sql.query(text, params || []) : sql(text, params || []);
    }
    function asQuery(text: string) {
      const strings = Object.assign([text], { raw: [text] }) as TemplateStringsArray;
      return sql(strings);
    }
    const pendingTxn: string[] = [];
    let inTxn = false;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const upper = chunk.replace(/\s+/g, " ").toUpperCase();
      if (upper === "BEGIN") {
        inTxn = true;
        pendingTxn.length = 0;
        continue;
      }
      if (upper === "COMMIT") {
        try {
          await sql.transaction(pendingTxn.map(asQuery));
        } catch (e: any) {
          const msg = String((e && e.message) || e || "");
          if (msg.toLowerCase().indexOf("authenticator") >= 0) continue;
          throw e;
        }
        inTxn = false;
        pendingTxn.length = 0;
        continue;
      }
      if (inTxn) {
        pendingTxn.push(chunk);
        continue;
      }
      try {
        await runSql(chunk, []);
      } catch (e: any) {
        const msg = String((e && e.message) || e || "");
        if (msg.toLowerCase().indexOf("authenticator") >= 0) continue;
        throw e;
      }
    }
    const userId = "ask-send-race-" + Date.now();
    const results = await reserveTen(userId);
    const ok = results.filter(function (row) {
      return row.ok;
    });
    try {
      assert.ok(ok.length <= ASK_SEND_RATE_WINDOW_MAX);
      assert.equal(ok.length, ASK_SEND_RATE_WINDOW_MAX);
      const counted = await sql`
        SELECT COUNT(*)::int AS n
        FROM public.ask_mike_send_log
        WHERE user_id = ${userId}
          AND status IN ('reserved', 'sent')
      `;
      assert.equal(Number(counted[0].n), ASK_SEND_RATE_WINDOW_MAX);
    } finally {
      // Cleanup DELETE needs the owner URL (MCUBED_AR_TEST_DATABASE_URL), not the app role.
      await sql`DELETE FROM public.ask_mike_send_log WHERE user_id = ${userId}`;
    }
  }
);
