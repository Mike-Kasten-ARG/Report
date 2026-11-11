/** Client-facing 500 copy for Returns Overview core / slices. Log the real error server-side. */
export const RETURNS_OVERVIEW_ERROR = "Couldn't load this chart. Retry";

export function returnsOverviewErrorJson() {
  return { error: RETURNS_OVERVIEW_ERROR };
}

/** Map a fetch/API failure to customer copy. Never pass Postgres text through. */
export function returnsOverviewCustomerError(
  d?: { error?: unknown } | null,
  err?: { name?: string; message?: string } | null,
  status?: number
) {
  if (err && err.name === "AbortError") return null;
  if (d && d.error) return RETURNS_OVERVIEW_ERROR;
  if (typeof status === "number" && status >= 400) return RETURNS_OVERVIEW_ERROR;
  if (err) return RETURNS_OVERVIEW_ERROR;
  return null;
}

export function logReturnsOverviewError(err: unknown) {
  const raw =
    err && typeof err === "object" && "message" in err
      ? String((err as { message?: unknown }).message || "")
      : String(err || "");
  if (raw && raw !== RETURNS_OVERVIEW_ERROR) console.error(err);
}
