import { apiGet, apiLogin, type ApiSession } from "../auth/api";
import { hasLiveE2eEnv, liveE2eSkipReason, readScreenshotDir, readTenants, type E2eUserKey } from "../env";
import { SUM_ENDPOINTS } from "./endpoints";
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
  status?: { combined: number; singles: Record<string, number> };
  detail: string;
};

function withQuery(path: string, extra: string | undefined): string {
  if (!extra) return path;
  return path + (path.indexOf("?") >= 0 ? "&" : "?") + extra.replace(/^\?/, "");
}

export async function runOneEndpoint(
  session: ApiSession,
  contract: EndpointContract,
  tenants: string[]
): Promise<LiveEndpointResult> {
  const singles: unknown[] = [];
  const singleStatus: Record<string, number> = {};
  for (let i = 0; i < tenants.length; i++) {
    const tag = tenants[i];
    const got = await apiGet(session, withQuery(contract.path, contract.query), { tenant: tag });
    singleStatus[tag] = got.status;
    if (got.status >= 400) {
      return {
        path: contract.path,
        ok: false,
        status: { combined: 0, singles: singleStatus },
        detail: "single tenant " + tag + " returned " + got.status,
      };
    }
    singles.push(got.json);
  }
  const combined = await apiGet(session, withQuery(contract.path, contract.query), {});
  if (combined.status >= 400) {
    const allowed = contract.allowStatuses || [];
    if (allowed.indexOf(combined.status) >= 0) {
      return {
        path: contract.path,
        ok: true,
        skipped: "combined status " + combined.status + " allowed",
        status: { combined: combined.status, singles: singleStatus },
        detail: "allowed status",
      };
    }
    return {
      path: contract.path,
      ok: false,
      status: { combined: combined.status, singles: singleStatus },
      detail: "combined returned " + combined.status,
    };
  }
  const result: SumResult = assertCombinedEqualsSum(combined.json, singles, contract);
  return {
    path: contract.path,
    ok: result.ok,
    status: { combined: combined.status, singles: singleStatus },
    detail: formatMismatches(contract.path, result),
  };
}

export async function runLiveSumContract(opts?: {
  user?: E2eUserKey;
  endpoints?: EndpointContract[];
  tenants?: string[];
}): Promise<{ skipped: string | null; results: LiveEndpointResult[]; ok: boolean }> {
  if (!hasLiveE2eEnv()) {
    return { skipped: liveE2eSkipReason(), results: [], ok: true };
  }
  const user = opts && opts.user ? opts.user : "mt_cpg_bf";
  const tenants = opts && opts.tenants ? opts.tenants : readTenants();
  const endpoints = opts && opts.endpoints ? opts.endpoints : SUM_ENDPOINTS;
  const session = await apiLogin(user);
  const results: LiveEndpointResult[] = [];
  let ok = true;
  for (let i = 0; i < endpoints.length; i++) {
    const one = await runOneEndpoint(session, endpoints[i], tenants);
    results.push(one);
    if (!one.ok) ok = false;
  }
  return { skipped: null, results: results, ok: ok };
}

export function writeSumMarkdown(results: LiveEndpointResult[], batch: string, envName: string): string {
  const dir = readScreenshotDir();
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, "cc-" + batch + "-sums.md");
  const lines = ["# cc-" + batch + " combined = sum of singles (" + envName + ")", ""];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    lines.push("## " + r.path);
    lines.push(r.ok ? "PASS" : "FAIL");
    if (r.skipped) lines.push("skipped: " + r.skipped);
    lines.push("```");
    lines.push(r.detail);
    lines.push("```");
    lines.push("");
  }
  writeFileSync(dest, lines.join("\n"));
  return dest;
}
