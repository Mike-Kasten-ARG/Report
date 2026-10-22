import { runtimeCacheGetOrLoad, runtimeCacheKey } from "./runtimeCache";
import type { ArPaidSlice } from "./arPaidMerge";
import type { TenantScope } from "./tenant-scope";

/** 10 minutes: first cold load still pays; repeats and other same-scope users do not. */
export const AR_PAID_CACHE_TTL_MS = 10 * 60 * 1000;
export const AR_PAID_TENANT_CONCURRENCY = 2;
export const AR_PAID_TIMEOUT_MESSAGE =
  "AR Paid took too long for this date range. Try again, or pick a shorter year in the sidebar.";
export const AR_PAID_RETRY_AFTER_SECONDS = 2;

export type ArPaidQueryKey = {
  startDate?: string | null;
  endDate?: string | null;
  salesman?: string | null;
  branch?: string | null;
  customer?: string | null;
  discounted?: string | null;
  paidOnTime?: string | null;
  gl?: string | null;
  period?: string | null;
};

function token(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  return text && text !== "all" ? text : "";
}

function salesmanLockToken(scope: TenantScope) {
  const tags = scope.tenantTags.slice();
  const parts: string[] = [];
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    const codes = Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tag)
      ? scope.salesmanByTenant[tag]
      : null;
    if (codes == null) parts.push(tag + "=*");
    else parts.push(tag + "=[" + codes.slice().sort().join(",") + "]");
  }
  return parts.join(";");
}

export function arPaidSliceCacheKey(scope: TenantScope, q: ArPaidQueryKey) {
  return runtimeCacheKey([
    "ar-paid",
    scope.cacheKey,
    scope.primary.tag,
    scope.primary.id,
    salesmanLockToken(scope),
    token(q.startDate),
    token(q.endDate),
    token(q.salesman),
    token(q.branch),
    token(q.customer),
    token(q.discounted),
    token(q.paidOnTime),
    token(q.gl),
    token(q.period),
  ]);
}

export type ArPaidRetryInfo = {
  tenantTag: string;
  elapsedMs: number;
  sqlstate: string;
};

export function statementTimeoutSqlstate(err: unknown) {
  if (!err || typeof err !== "object") return "57014";
  const row = err as { code?: unknown; sqlstate?: unknown; cause?: { code?: unknown } };
  const code = String(row.code || row.sqlstate || (row.cause && row.cause.code) || "").trim();
  return code || "57014";
}

export function isStatementTimeoutError(err: unknown) {
  if (!err || typeof err !== "object") return false;
  const row = err as { code?: unknown; sqlstate?: unknown; cause?: { code?: unknown }; message?: unknown; detail?: unknown };
  const code = String(row.code || row.sqlstate || (row.cause && row.cause.code) || "");
  if (code === "57014") return true;
  const msg = String(row.message || row.detail || "").toLowerCase();
  return msg.indexOf("statement timeout") >= 0 || msg.indexOf("canceling statement") >= 0;
}

export function logArPaidTimeoutRetry(info: ArPaidRetryInfo) {
  console.info(
    "ar-paid retry tenant=" +
      String(info.tenantTag || "") +
      " elapsed_ms=" +
      String(Math.max(0, Math.round(info.elapsedMs))) +
      " sqlstate=" +
      String(info.sqlstate || "57014")
  );
}

export function arPaidServerTiming(totalMs: number, retriedTenants: number) {
  const dur = Math.max(0, Math.round(Number(totalMs) || 0));
  const n = Math.max(0, Math.round(Number(retriedTenants) || 0));
  return "arpaid;dur=" + dur + ", arpaid-retry;desc=\"" + n + "\"";
}

export function applyArPaidServerTiming<T extends { headers: { set: (name: string, value: string) => void } }>(
  res: T,
  startedAt: number,
  retriedTenants: number,
  now = Date.now()
): T {
  res.headers.set("Server-Timing", arPaidServerTiming(now - startedAt, retriedTenants));
  return res;
}

export async function withTimeoutRetry<T>(
  load: () => Promise<T>,
  opts?: { tenantTag?: string; onRetry?: (info: ArPaidRetryInfo) => void; now?: () => number }
): Promise<T> {
  const now = opts && opts.now ? opts.now : Date.now;
  const started = now();
  try {
    return await load();
  } catch (err) {
    if (!isStatementTimeoutError(err)) throw err;
    const info: ArPaidRetryInfo = {
      tenantTag: String((opts && opts.tenantTag) || ""),
      elapsedMs: now() - started,
      sqlstate: statementTimeoutSqlstate(err),
    };
    logArPaidTimeoutRetry(info);
    if (opts && opts.onRetry) opts.onRetry(info);
    return await load();
  }
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const cap = Math.max(1, Math.min(Number(limit) || 1, items.length || 1));
  async function worker() {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      out[index] = await fn(items[index], index);
    }
  }
  const workers: Promise<void>[] = [];
  for (let i = 0; i < cap; i++) workers.push(worker());
  await Promise.all(workers);
  return out;
}

function skipPaidCache() {
  return Boolean(process.env.NODE_TEST_CONTEXT);
}

export async function loadPaidSliceCached(
  scope: TenantScope,
  q: ArPaidQueryKey,
  load: () => Promise<ArPaidSlice>,
  onRetry?: (info: ArPaidRetryInfo) => void
): Promise<ArPaidSlice> {
  const run = function () {
    return withTimeoutRetry(load, { tenantTag: scope.primary.tag, onRetry: onRetry });
  };
  if (skipPaidCache()) return run();
  return runtimeCacheGetOrLoad(arPaidSliceCacheKey(scope, q), run, AR_PAID_CACHE_TTL_MS);
}

export function arPaidHttpError(err: unknown) {
  if (isStatementTimeoutError(err)) {
    return { error: AR_PAID_TIMEOUT_MESSAGE, status: 503, retryAfter: String(AR_PAID_RETRY_AFTER_SECONDS) };
  }
  const message = err && typeof err === "object" && "message" in err ? String((err as { message?: unknown }).message || "") : "";
  return { error: message || "AR Paid failed to load.", status: 500 };
}
