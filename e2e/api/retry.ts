export const LIVE_CALL_GAP_MS = 2000;
export const LIVE_FETCH_TIMEOUT_MS = 30000;

export type RetryKind = "ok" | "retry" | "stop" | "fail";

export function classifyLiveStatus(status: number): RetryKind {
  if (status === 429) return "stop";
  if (status >= 500 && status < 600) return "retry";
  return "ok";
}

export function isTimeoutError(err: unknown): boolean {
  if (!err) return false;
  const name = String((err as { name?: string }).name || "");
  const msg = String((err as { message?: string }).message || err);
  return name === "TimeoutError" || name === "AbortError" || /timeout|aborted/i.test(msg);
}

export async function sleep(ms: number): Promise<void> {
  await new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

export type LiveFetchResult = {
  status: number;
  json: unknown;
  url: string;
  retries: number;
  stopped?: string;
};

export type LiveFetchFn = (
  url: string,
  headers: Record<string, string>
) => Promise<{ status: number; json: unknown; url: string }>;

/**
 * One retry on 5xx/timeout. Stop on 429. Caller owns the ≥2s gap between calls.
 */
export async function fetchWithRetry(
  fetchOnce: LiveFetchFn,
  url: string,
  headers: Record<string, string>
): Promise<LiveFetchResult> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const got = await fetchOnce(url, headers);
      const kind = classifyLiveStatus(got.status);
      if (kind === "stop") {
        return {
          status: got.status,
          json: got.json,
          url: got.url,
          retries: attempt,
          stopped: "HTTP 429 — stopping live sum",
        };
      }
      if (kind === "retry" && attempt === 0) continue;
      if (kind === "retry") {
        return {
          status: got.status,
          json: got.json,
          url: got.url,
          retries: attempt,
          stopped: "HTTP " + got.status + " after retry — stopping live sum",
        };
      }
      return { status: got.status, json: got.json, url: got.url, retries: attempt };
    } catch (err) {
      lastErr = err;
      if (isTimeoutError(err) && attempt === 0) continue;
      if (isTimeoutError(err)) {
        return {
          status: 0,
          json: null,
          url: url,
          retries: attempt,
          stopped: "timeout after retry — stopping live sum",
        };
      }
      throw err;
    }
  }
  throw lastErr || new Error("live fetch failed");
}
