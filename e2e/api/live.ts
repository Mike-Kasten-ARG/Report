import { apiGet, apiLogin, type ApiSession } from "../auth/api";
import {
  hasCredentials,
  hasLiveE2eEnv,
  liveE2eSkipReason,
  readScreenshotDir,
  readTenants,
  type E2eUserKey,
} from "../env";
import { SUM_ENDPOINTS, sumEndpointsForUser } from "./endpoints";
import { LIVE_CALL_GAP_MS, classifyLiveStatus, fetchWithRetry, sleep } from "./retry";
import {
  assertCombinedEqualsSum,
  formatMismatches,
  type EndpointContract,
  type SumResult,
} from "./sum";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type LiveEndpointResult = {
  path: string;
  ok: boolean;
  skipped?: string;
  stopped?: string;
  status?: { combined: number; singles: Record<string, number> };
  detail: string;
  retries?: number;
};

function withQuery(path: string, extra: string | undefined): string {
  if (!extra) return path;
  return path + (path.indexOf("?") >= 0 ? "&" : "?") + extra.replace(/^\?/, "");
}

async function liveGet(
  session: ApiSession,
  path: string,
  query: Record<string, string>
): Promise<{ status: number; json: unknown; url: string; retries: number; stopped?: string }> {
  const wrapped = async function () {
    return apiGet(session, path, query);
  };
  return fetchWithRetry(
    async function () {
      const got = await wrapped();
      return { status: got.status, json: got.json, url: got.url };
    },
    path,
    {}
  );
}

export async function runOneEndpoint(
  session: ApiSession,
  contract: EndpointContract,
  tenants: string[],
  opts?: { gapMs?: number }
): Promise<LiveEndpointResult> {
  const gap = opts && opts.gapMs != null ? opts.gapMs : LIVE_CALL_GAP_MS;
  const singles: unknown[] = [];
  const singleStatus: Record<string, number> = {};
  let retries = 0;
  let calls = 0;

  async function spacedGet(query: Record<string, string>) {
    if (calls > 0) await sleep(gap);
    calls += 1;
    const got = await liveGet(session, withQuery(contract.path, contract.query), query);
    retries += got.retries;
    return got;
  }

  for (let i = 0; i < tenants.length; i++) {
    const tag = tenants[i];
    const got = await spacedGet({ tenant: tag });
    singleStatus[tag] = got.status;
    if (got.stopped) {
      return {
        path: contract.path,
        ok: false,
        stopped: got.stopped,
        status: { combined: 0, singles: singleStatus },
        detail: got.stopped,
        retries: retries,
      };
    }
    if (got.status >= 500) {
      return {
        path: contract.path,
        ok: false,
        stopped: "HTTP " + got.status + " after retry — stopping live sum",
        status: { combined: 0, singles: singleStatus },
        detail: "single tenant " + tag + " returned " + got.status + " after retry",
        retries: retries,
      };
    }
    if (got.status >= 400) {
      const kind = classifyLiveStatus(got.status);
      return {
        path: contract.path,
        ok: false,
        stopped: kind === "stop" ? "HTTP " + got.status + " — stopping live sum" : undefined,
        status: { combined: 0, singles: singleStatus },
        detail: "single tenant " + tag + " returned " + got.status + (kind === "stop" ? " (stop)" : ""),
        retries: retries,
      };
    }
    singles.push(got.json);
  }

  const combined = await spacedGet({ tenant: "all" });
  if (combined.stopped) {
    return {
      path: contract.path,
      ok: false,
      stopped: combined.stopped,
      status: { combined: combined.status, singles: singleStatus },
      detail: combined.stopped,
      retries: retries,
    };
  }
  if (combined.status >= 500) {
    return {
      path: contract.path,
      ok: false,
      stopped: "HTTP " + combined.status + " after retry — stopping live sum",
      status: { combined: combined.status, singles: singleStatus },
      detail: "combined returned " + combined.status + " after retry",
      retries: retries,
    };
  }
  if (combined.status >= 400) {
    const allowed = contract.allowStatuses || [];
    if (allowed.indexOf(combined.status) >= 0) {
      return {
        path: contract.path,
        ok: true,
        skipped: "combined status " + combined.status + " allowed",
        status: { combined: combined.status, singles: singleStatus },
        detail: "allowed status",
        retries: retries,
      };
    }
    return {
      path: contract.path,
      ok: false,
      status: { combined: combined.status, singles: singleStatus },
      detail: "combined returned " + combined.status,
      retries: retries,
    };
  }
  const result: SumResult = assertCombinedEqualsSum(combined.json, singles, contract);
  return {
    path: contract.path,
    ok: result.ok,
    status: { combined: combined.status, singles: singleStatus },
    detail: formatMismatches(contract.path, result),
    retries: retries,
  };
}

export async function runLiveSumContract(opts?: {
  user?: E2eUserKey;
  endpoints?: EndpointContract[];
  tenants?: string[];
  gapMs?: number;
}): Promise<{ skipped: string | null; results: LiveEndpointResult[]; ok: boolean; stopped?: string }> {
  if (!hasLiveE2eEnv()) {
    return { skipped: liveE2eSkipReason(), results: [], ok: true };
  }
  const user = opts && opts.user ? opts.user : "mt_cpg_bf";
  const tenants = opts && opts.tenants ? opts.tenants : readTenants();
  const endpoints = opts && opts.endpoints ? opts.endpoints : sumEndpointsForUser(user, SUM_ENDPOINTS);
  if (!hasCredentials(user)) {
    return { skipped: "no credentials env for " + user, results: [], ok: true };
  }
  const session = await apiLogin(user);
  const results: LiveEndpointResult[] = [];
  let ok = true;
  let stopped: string | undefined;
  const gap = opts && opts.gapMs != null ? opts.gapMs : LIVE_CALL_GAP_MS;
  for (let i = 0; i < endpoints.length; i++) {
    if (i > 0) await sleep(gap);
    const one = await runOneEndpoint(session, endpoints[i], tenants, { gapMs: gap });
    results.push(one);
    if (one.stopped) {
      ok = false;
      stopped = one.stopped;
      break;
    }
    if (!one.ok) ok = false;
  }
  return { skipped: null, results: results, ok: ok, stopped: stopped };
}

export const LIVE_SUM_USERS: E2eUserKey[] = ["mt_cpg_bf", "sales_code"];

export type LiveSumPass = {
  user: E2eUserKey;
  skipped: string | null;
  results: LiveEndpointResult[];
  ok: boolean;
  stopped?: string;
};

/** mt_cpg_bf full contract, then a sales_code (rep-locked) pass without GL. */
export async function runLiveSumPasses(opts?: {
  tenants?: string[];
  gapMs?: number;
}): Promise<{ skipped: string | null; passes: LiveSumPass[]; ok: boolean; stopped?: string }> {
  if (!hasLiveE2eEnv()) {
    return { skipped: liveE2eSkipReason(), passes: [], ok: true };
  }
  const passes: LiveSumPass[] = [];
  let ok = true;
  let stopped: string | undefined;
  for (let i = 0; i < LIVE_SUM_USERS.length; i++) {
    const user = LIVE_SUM_USERS[i];
    const ran = await runLiveSumContract({
      user: user,
      tenants: opts && opts.tenants,
      gapMs: opts && opts.gapMs,
    });
    const pass: LiveSumPass = {
      user: user,
      skipped: ran.skipped,
      results: ran.results,
      ok: ran.ok,
      stopped: ran.stopped,
    };
    passes.push(pass);
    if (ran.skipped) continue;
    if (ran.stopped) {
      ok = false;
      stopped = user + ": " + ran.stopped;
      break;
    }
    if (!ran.ok) ok = false;
  }
  return { skipped: null, passes: passes, ok: ok, stopped: stopped };
}

export function writeSumMarkdown(results: LiveEndpointResult[], batch: string, envName: string): string {
  const dir = readScreenshotDir();
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, "cc-" + batch + "-sums.md");
  const lines = [
    "# cc-" + batch + " combined = sum of singles (" + envName + ")",
    "",
    "Gap between live calls: " + LIVE_CALL_GAP_MS + "ms. One retry on 5xx/timeout. Stop on 429.",
    "",
  ];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    lines.push("## " + r.path);
    lines.push(r.stopped ? "STOP" : r.ok ? "PASS" : "FAIL");
    if (r.skipped) lines.push("skipped: " + r.skipped);
    if (r.stopped) lines.push("stopped: " + r.stopped);
    if (r.retries) lines.push("retries: " + r.retries);
    if (r.status) {
      const tags = Object.keys(r.status.singles);
      const singleBits: string[] = [];
      for (let t = 0; t < tags.length; t++) {
        singleBits.push(tags[t] + "=" + r.status.singles[tags[t]]);
      }
      lines.push("status combined=" + r.status.combined + " singles[" + singleBits.join(", ") + "]");
    }
    lines.push("```");
    lines.push(r.detail);
    lines.push("```");
    lines.push("");
  }
  writeFileSync(dest, lines.join("\n"));
  return dest;
}
