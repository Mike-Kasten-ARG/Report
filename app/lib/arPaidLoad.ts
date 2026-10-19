import { runtimeCacheGetOrLoad, runtimeCacheKey } from "./runtimeCache";
import type { ArPaidSlice } from "./arPaidMerge";
import type { TenantScope } from "./tenant-scope";

/** 10 minutes: first cold load still pays; repeats and other same-scope users do not. */
export const AR_PAID_CACHE_TTL_MS = 10 * 60 * 1000;
export const AR_PAID_TENANT_CONCURRENCY = 2;
export const AR_PAID_TIMEOUT_MESSAGE =
  "AR Paid took too long for this date range. Try again, or pick a shorter year in the sidebar.";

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

export function isStatementTimeoutError(err: unknown) {
  if (!err || typeof err !== "object") return false;
  const row = err as { code?: unknown; sqlstate?: unknown; cause?: { code?: unknown }; message?: unknown; detail?: unknown };
  const code = String(row.code || row.sqlstate || (row.cause && row.cause.code) || "");
  if (code === "57014") return true;
  const msg = String(row.message || row.detail || "").toLowerCase();
  return msg.indexOf("statement timeout") >= 0 || msg.indexOf("canceling statement") >= 0;
}

export async function withTimeoutRetry<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (err) {
    if (!isStatementTimeoutError(err)) throw err;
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
  load: () => Promise<ArPaidSlice>
): Promise<ArPaidSlice> {
  const run = function () {
    return withTimeoutRetry(load);
  };
  if (skipPaidCache()) return run();
  return runtimeCacheGetOrLoad(arPaidSliceCacheKey(scope, q), run, AR_PAID_CACHE_TTL_MS);
}

export function arPaidHttpError(err: unknown) {
  if (isStatementTimeoutError(err)) {
    return { error: AR_PAID_TIMEOUT_MESSAGE, status: 500 };
  }
  const message = err && typeof err === "object" && "message" in err ? String((err as { message?: unknown }).message || "") : "";
  return { error: message || "AR Paid failed to load.", status: 500 };
}
