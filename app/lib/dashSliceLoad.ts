/**
 * Shared core-then-slices failure / retry helpers for overview dashboards.
 * Slice failures must not blank already-painted core data.
 */

export const DASH_SLICES_ERROR = "Couldn't load this section.";

export type DashSliceSectionState = "loading" | "ready" | "empty" | "error";
export type DashRetryScope = "slices" | "all";

/** Empty rows after a failed/timed-out slice are an error, not a real empty book. */
export function dashSliceSectionState(opts: {
  filling?: boolean;
  failed?: boolean;
  rows?: unknown[] | null;
}): DashSliceSectionState {
  const rows = opts.rows || [];
  if (rows.length) return "ready";
  if (opts.filling) return "loading";
  if (opts.failed) return "error";
  return "empty";
}

/** Retry only the failed slice request when core (or other) data is already on screen. */
export function dashRetryScope(opts: { hasData: boolean; slicesFailed: boolean }): DashRetryScope {
  return opts.hasData && opts.slicesFailed ? "slices" : "all";
}

/**
 * Map a slice JSON body, thrown fetch, or HTTP status to customer copy.
 * AbortError is ignored. Never pass Postgres / stack text through.
 */
export function dashSliceErrorMessage(
  d?: { error?: unknown } | null,
  err?: { name?: string; message?: string } | null,
  status?: number
): string | null {
  if (err && err.name === "AbortError") return null;
  if (d && d.error) return DASH_SLICES_ERROR;
  if (typeof status === "number" && status >= 400) return DASH_SLICES_ERROR;
  if (err) return DASH_SLICES_ERROR;
  return null;
}

export function logDashSliceError(raw: unknown) {
  const msg = raw == null ? "" : String(raw);
  if (msg && msg !== DASH_SLICES_ERROR) console.error(raw);
}
