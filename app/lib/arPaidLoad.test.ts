import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  AR_PAID_CACHE_TTL_MS,
  AR_PAID_RETRY_AFTER_SECONDS,
  AR_PAID_TENANT_CONCURRENCY,
  AR_PAID_TIMEOUT_MESSAGE,
  applyArPaidServerTiming,
  arPaidHttpError,
  arPaidServerTiming,
  arPaidSliceCacheKey,
  isStatementTimeoutError,
  loadPaidSliceCached,
  mapWithConcurrency,
  withTimeoutRetry,
} from "./arPaidLoad";
import { runtimeCacheClear } from "./runtimeCache";
import { buildTenantScope } from "./tenant-scope";
import { parseYearMonth } from "./parseYearMonth";

function read(rel: string) {
  return readFileSync(rel, "utf8");
}

function sqlTemplatesFromSource(source: string) {
  const out: string[] = [];
  const re = /sql`([\s\S]*?)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    out.push(match[1]);
  }
  return out;
}

function scopeFor(tag: string, codes: string[] | null, demo = false) {
  return buildTenantScope({
    tenants: [{ id: tag + "-id", tag: tag, name: tag.toUpperCase() }],
    salesmanByTenant: { [tag]: codes },
    demo: demo,
    mode: "single",
  });
}

const filters = {
  startDate: "2024-01-01",
  endDate: "2026-10-19",
  salesman: null,
  branch: null,
  customer: null,
  discounted: null,
  paidOnTime: null,
  gl: null,
  period: null as string | null,
};

test("AR paid cache key includes tenant, salesman lock, filters, and demo; never collapses different scopes", function () {
  const master = arPaidSliceCacheKey(scopeFor("ws", null), filters);
  const salesman = arPaidSliceCacheKey(scopeFor("ws", ["CT"]), filters);
  const otherTenant = arPaidSliceCacheKey(scopeFor("cpg", null), filters);
  const demo = arPaidSliceCacheKey(scopeFor("ws", null, true), filters);
  const period = arPaidSliceCacheKey(scopeFor("ws", null), Object.assign({}, filters, { period: "2026-01" }));
  const salesmanFilter = arPaidSliceCacheKey(scopeFor("ws", null), Object.assign({}, filters, { salesman: "CT" }));
  assert.notEqual(master, salesman);
  assert.notEqual(master, otherTenant);
  assert.notEqual(master, demo);
  assert.notEqual(master, period);
  assert.notEqual(master, salesmanFilter);
  assert.equal(master, arPaidSliceCacheKey(scopeFor("ws", null), filters));
  assert.match(master, /ar-paid/);
  assert.match(master, /ws/);
  assert.ok(AR_PAID_CACHE_TTL_MS >= 5 * 60 * 1000);
  assert.ok(AR_PAID_CACHE_TTL_MS <= 15 * 60 * 1000);
});

test("AR paid retries a statement timeout once, then returns a clear error", async function () {
  runtimeCacheClear();
  let loads = 0;
  const recovered = await withTimeoutRetry(async function () {
    loads += 1;
    if (loads === 1) {
      const err = new Error("canceling statement due to statement timeout");
      (err as { code?: string }).code = "57014";
      throw err;
    }
    return { ok: true };
  });
  assert.deepEqual(recovered, { ok: true });
  assert.equal(loads, 2);

  let hard = 0;
  await assert.rejects(
    function () {
      return withTimeoutRetry(async function () {
        hard += 1;
        const err = new Error("canceling statement due to statement timeout");
        (err as { code?: string }).code = "57014";
        throw err;
      });
    },
    function (err: unknown) {
      assert.equal(isStatementTimeoutError(err), true);
      return true;
    }
  );
  assert.equal(hard, 2);

  let other = 0;
  await assert.rejects(
    function () {
      return withTimeoutRetry(async function () {
        other += 1;
        throw new Error("relation missing");
      });
    },
    /relation missing/
  );
  assert.equal(other, 1);

  const timeoutHttp = arPaidHttpError({ code: "57014", message: "canceling statement due to statement timeout" });
  assert.equal(timeoutHttp.status, 503);
  assert.equal(timeoutHttp.retryAfter, String(AR_PAID_RETRY_AFTER_SECONDS));
  assert.equal(timeoutHttp.error, AR_PAID_TIMEOUT_MESSAGE);
  assert.doesNotMatch(timeoutHttp.error, /57014/);

  const otherHttp = arPaidHttpError(new Error("relation missing"));
  assert.equal(otherHttp.status, 500);
  assert.equal(otherHttp.retryAfter, undefined);
  assert.doesNotMatch(otherHttp.error, /relation missing/);
  assert.equal(otherHttp.error, "Something went wrong");
});

test("AR paid Server-Timing header covers retry and no-retry without tenant names", async function () {
  const none = arPaidServerTiming(315, 0);
  assert.equal(none, 'arpaid;dur=315, arpaid-retry;desc="0"');
  assert.doesNotMatch(none, /ws|cpg|bf|57014|tenant=/);

  const retried = arPaidServerTiming(9982, 1);
  assert.equal(retried, 'arpaid;dur=9982, arpaid-retry;desc="1"');
  assert.doesNotMatch(retried, /ws|cpg|bf|57014|tenant=/);

  const noRetryRes = applyArPaidServerTiming(new Response("{}"), 1000, 0, 1250);
  assert.equal(noRetryRes.headers.get("Server-Timing"), 'arpaid;dur=250, arpaid-retry;desc="0"');

  const retryRes = applyArPaidServerTiming(new Response("{}"), 0, 2, 9982);
  assert.equal(retryRes.headers.get("Server-Timing"), 'arpaid;dur=9982, arpaid-retry;desc="2"');
  assert.doesNotMatch(String(retryRes.headers.get("Server-Timing")), /ws|cpg|bf/);

  const exhausted = arPaidHttpError({ code: "57014", message: "canceling statement due to statement timeout" });
  const exhaustedRes = applyArPaidServerTiming(
    new Response(JSON.stringify({ error: exhausted.error }), {
      status: exhausted.status,
      headers: { "Retry-After": String(exhausted.retryAfter) },
    }),
    0,
    1,
    7500
  );
  assert.equal(exhaustedRes.status, 503);
  assert.equal(exhaustedRes.headers.get("Retry-After"), String(AR_PAID_RETRY_AFTER_SECONDS));
  assert.equal(exhaustedRes.headers.get("Server-Timing"), 'arpaid;dur=7500, arpaid-retry;desc="1"');

  const logs: string[] = [];
  const orig = console.info;
  console.info = function (msg) {
    logs.push(String(msg));
  };
  let loads = 0;
  const events: Array<{ tenantTag: string; elapsedMs: number; sqlstate: string }> = [];
  let clock = 1_000;
  try {
    await withTimeoutRetry(
      async function () {
        loads += 1;
        if (loads === 1) {
          clock = 1_025;
          const err = new Error("canceling statement due to statement timeout");
          (err as { code?: string }).code = "57014";
          throw err;
        }
        return { ok: true };
      },
      {
        tenantTag: "ws",
        now: function () {
          return clock;
        },
        onRetry: function (info) {
          events.push(info);
        },
      }
    );
    assert.equal(loads, 2);
    assert.equal(events.length, 1);
    assert.equal(events[0].tenantTag, "ws");
    assert.equal(events[0].sqlstate, "57014");
    assert.equal(events[0].elapsedMs, 25);
    assert.equal(logs.length, 1);
    assert.match(logs[0], /tenant=ws/);
    assert.match(logs[0], /elapsed_ms=\d+/);
    assert.match(logs[0], /sqlstate=57014/);

    logs.length = 0;
    await withTimeoutRetry(async function () {
      return 1;
    }, { tenantTag: "ws" });
    assert.equal(logs.length, 0);

    const src = read("app/api/ar/paid/route.ts");
    assert.match(src, /applyArPaidServerTiming/);
    assert.match(src, /Retry-After/);
    assert.match(src, /Server-Timing|arPaidServerTiming|applyArPaidServerTiming/);
    assert.match(src, /internalErrorResponse/);
    assert.match(src, /fail\.status === 503/);
    assert.equal(src.indexOf("options=statement_timeout"), -1);
  } finally {
    console.info = orig;
  }
});

test("AR paid combined fan-out runs at most two tenants at a time", async function () {
  assert.equal(AR_PAID_TENANT_CONCURRENCY, 2);
  let inflight = 0;
  let max = 0;
  const order: number[] = [];
  const got = await mapWithConcurrency([1, 2, 3, 4], AR_PAID_TENANT_CONCURRENCY, async function (n) {
    inflight += 1;
    if (inflight > max) max = inflight;
    order.push(n);
    await new Promise(function (resolve) {
      setTimeout(resolve, 15);
    });
    inflight -= 1;
    return n * 10;
  });
  assert.deepEqual(got, [10, 20, 30, 40]);
  assert.ok(max <= 2, "max inflight " + max);
  assert.equal(order.length, 4);
});

test("sidebar Last 3 years still maps to the YoY window, not a per-screen year", function () {
  const now = new Date("2026-10-19T16:00:00.000Z");
  const parsed = parseYearMonth(new Request("http://local.test/api/ar/paid"), now);
  assert.equal(parsed.startDate, "2024-01-01");
  assert.equal(parsed.endDate, "2026-10-19");
  assert.equal(parsed.year, null);
  const year2026 = parseYearMonth(new Request("http://local.test/api/ar/paid?year=2026"), now);
  assert.equal(year2026.startDate, "2026-01-01");
  const src = read("app/components/SidebarFilters.tsx");
  const rail = read("app/lib/sidebarRail.ts");
  assert.match(rail, /value: "Last 3 years"/);
  assert.match(rail, /option: "Last 3 years"/);
  assert.match(src, /sidebarYearIdleChip\(pathname\)/);
  assert.match(src, /option value="all"/);
  assert.match(src, /\{yearIdle\.option\}/);
});

test("AR paid KPI period/month filter is also applied to Adjustments by GL, and paid_date is parsed once", function () {
  const route = read("app/api/ar/paid/route.ts");
  const src = read("app/lib/arPaidSlice.ts");
  const templates = sqlTemplatesFromSource(src);
  assert.equal(templates.length, 2, "paid invoices + GL adjustments only");
  const gl = templates.filter(function (sql) {
    return sql.indexOf("nte_accounting_payments_ar") >= 0;
  })[0];
  const kpi = templates.filter(function (sql) {
    return sql.indexOf("as paid") >= 0 && sql.indexOf("nte_accounting_invoice_paid") >= 0;
  })[0];
  assert.ok(kpi);
  assert.ok(gl);
  assert.match(kpi, /WITH bounded AS/);
  assert.match(kpi, /p\.paid_date LIKE ANY\(\$\{prefixLikes\}::text\[\]\)/);
  assert.match(kpi, /CROSS JOIN LATERAL/);
  assert.match(kpi, /dt\.paid_date BETWEEN/);
  assert.match(kpi, /INNER JOIN unnest\(/);
  assert.match(kpi, /LIMIT 400/);
  assert.match(kpi, /as label/);
  const likeAt = kpi.indexOf("p.paid_date LIKE ANY");
  const lateralAt = kpi.indexOf("CROSS JOIN LATERAL");
  const betweenAt = kpi.indexOf("dt.paid_date BETWEEN");
  assert.ok(likeAt >= 0 && likeAt < lateralAt, "raw text likes must run before date parse");
  assert.ok(lateralAt < betweenAt, "parse must happen before BETWEEN");
  assert.equal(kpi.indexOf("TRIM(p.paid_date)"), -1);
  assert.ok((kpi.match(/nte_accounting_invoice_paid/g) || []).length === 1);
  const paidAt = kpi.indexOf("nte_accounting_invoice_paid");
  const unnestAt = kpi.indexOf("unnest(", paidAt);
  assert.ok(unnestAt > paidAt);
  assert.ok(unnestAt - paidAt <= 2500, "unnest too far from invoice_paid: " + (unnestAt - paidAt));
  const payAt = gl.indexOf("nte_accounting_payments_ar");
  const payUnnestAt = gl.indexOf("unnest(", payAt);
  assert.ok(payUnnestAt > payAt);
  assert.ok(payUnnestAt - payAt <= 2500, "unnest too far from payments_ar: " + (payUnnestAt - payAt));
  assert.match(route, /mapWithConcurrency\(scope\.tenantTags, AR_PAID_TENANT_CONCURRENCY/);
  assert.match(route, /loadPaidSliceCached/);
  assert.match(gl, /TO_CHAR\(dt\.pay_date, 'YYYY'\)/);
  assert.match(gl, /TO_CHAR\(dt\.pay_date, 'YYYY-MM'\)/);
  assert.match(gl, /LENGTH\(\$\{period\}\)/);
  assert.match(gl, /pay\."date" LIKE ANY/);
  assert.equal(src.indexOf("SET LOCAL statement_timeout"), -1);
  assert.equal(/ALTER\s+TABLE\s+.*nte_/i.test(src), false);
  assert.equal(/CREATE\s+INDEX/i.test(src), false);
  assert.equal(src.indexOf("NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '')"), -1);
  assert.equal(route.indexOf("ALTER TABLE"), -1);
});

test("loadPaidSliceCached does not share hits across salesman locks", async function () {
  runtimeCacheClear();
  const prev = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  let loads = 0;
  async function load(tag: string) {
    loads += 1;
    return { tag: tag, n: loads } as never;
  }
  try {
    const a = await loadPaidSliceCached(scopeFor("ws", ["CT"]), filters, function () {
      return load("a");
    });
    const b = await loadPaidSliceCached(scopeFor("ws", ["CT"]), filters, function () {
      return load("b");
    });
    const c = await loadPaidSliceCached(scopeFor("ws", ["H"]), filters, function () {
      return load("c");
    });
    assert.equal(a.tag, "a");
    assert.equal(b.tag, "a");
    assert.equal(c.tag, "c");
    assert.equal(loads, 2);
  } finally {
    if (prev == null) delete process.env.NODE_TEST_CONTEXT;
    else process.env.NODE_TEST_CONTEXT = prev;
    runtimeCacheClear();
  }
});
