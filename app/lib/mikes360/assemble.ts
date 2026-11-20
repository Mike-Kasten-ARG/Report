/**
 * Shared Mike's 360 assembly helpers.
 * Customer / Salesman / Vendor loaders call existing tenant APIs through these.
 */

import {
  FAIL_CLOSED_SALESMAN_SCOPE,
  scopedSalesmanFilterValue,
  type SalesmanScope,
} from "../auth/salesmanFilter";
import { peekRequestSalesmanScope } from "../auth/salesmanRequestScope";
import { headersWithoutInternalBriefSecret } from "../auth/sessionTenant";
import { TenantAuthError } from "../auth/tenantAuthError";
import { INTERNAL_ERROR_MESSAGE } from "../http/publicErrorMessage";
import { SALESMAN_NONE_SENTINEL } from "../auth/userTypes";
import { requestedTenantFromRequest, requestedTenantFromSearch } from "../tenant-scope";
import { isPickOneTenantError, PICK_ONE_TENANT } from "../tenantScopeConstants";

/**
 * Mike's 360 loaders must not fall open when peek/ALS is unbound.
 * Prefer the session scope from requireApiTenantTab; otherwise peek; else empty book.
 */
export function resolve360SalesmanScope(explicit?: SalesmanScope | null): SalesmanScope {
  if (explicit) return explicit;
  const peeked = peekRequestSalesmanScope();
  if (peeked) return peeked;
  return FAIL_CLOSED_SALESMAN_SCOPE;
}

export function scoped360Salesman(value: unknown, scope?: SalesmanScope | null) {
  return scopedSalesmanFilterValue(value, scope);
}

/** CSV + repeated `salesman=` params, then intersect with the session scope. */
export function scoped360SalesmanFromParams(
  searchParams: { getAll(name: string): string[] },
  scope?: SalesmanScope | null
) {
  return scoped360Salesman(searchParams.getAll("salesman").join(","), scope);
}

/**
 * Salesman 360 is one identity, but the scoped salesman param may be a CSV of
 * assigned codes. Honor the full intersected list. `__none__` stays empty —
 * never coerce it to "" (that falls back to the assigned-rep chooser).
 */
export function resolveSalesman360Selection(value: unknown, scope?: SalesmanScope | null): {
  kind: "none" | "chooser" | "codes";
  salesman: string;
} {
  const selected = scoped360Salesman(value, scope);
  if (selected === SALESMAN_NONE_SENTINEL) {
    return { kind: "none", salesman: SALESMAN_NONE_SENTINEL };
  }
  if (!selected || selected === "all") {
    return { kind: "chooser", salesman: "" };
  }
  return { kind: "codes", salesman: selected };
}

export type Mikes360Filters = {
  year: string;
  month: string;
  salesman: string;
  branch: string;
  productLine?: string;
  priceGroup?: string;
  tenant?: string;
};

export type Mikes360LoadMode = "core" | "slices" | "full";

/** core = identity/KPIs first; slices = remaining panels. Default is a single full payload. */
export function mikes360LoadMode(searchParams: URLSearchParams): Mikes360LoadMode {
  if (searchParams.get("core") === "1") return "core";
  if (searchParams.get("slices") === "1") return "slices";
  return "full";
}

export type Mikes360Call<T = any> = {
  ok: boolean;
  error: string;
  data: T | null;
};

export function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function text(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function filterParams(filters: Mikes360Filters, extra?: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  if (filters.year && filters.year !== "all") params.set("year", filters.year);
  if (filters.month && filters.month !== "all") params.set("month", filters.month);
  if (filters.salesman && filters.salesman !== "all") params.set("salesman", filters.salesman);
  if (filters.branch && filters.branch !== "all") params.set("branch", filters.branch);
  if (filters.productLine && filters.productLine !== "all") params.set("productLine", filters.productLine);
  if (filters.priceGroup && filters.priceGroup !== "all") params.set("priceGroup", filters.priceGroup);
  if (filters.tenant && filters.tenant !== "all") params.set("tenant", filters.tenant);
  if (extra) {
    const keys = Object.keys(extra);
    for (let i = 0; i < keys.length; i++) {
      const value = extra[keys[i]];
      if (value != null && String(value).trim() && String(value).trim() !== "all") {
        params.set(keys[i], String(value).trim());
      }
    }
  }
  return params;
}

export function scopedRequest(
  request: Request,
  path: string,
  filters: Mikes360Filters,
  extra?: Record<string, string | undefined>
) {
  const params = filterParams(filters, extra);
  if (!params.get("tenant") && !params.get("tenantId") && !params.get("companyTag") && !params.get("_tenant")) {
    try {
      const inbound = requestedTenantFromRequest(request) || requestedTenantFromSearch(new URL(request.url).searchParams);
      if (inbound) params.set("tenant", inbound);
    } catch {
      /* ignore */
    }
  }
  const qs = params.toString();
  return new Request("http://360.local" + path + (qs ? "?" + qs : ""), {
    headers: headersWithoutInternalBriefSecret(request.headers),
    method: "GET",
  });
}

/** Nested 360 slice errors stay in a 200 payload — never put SQL/stacks in that string. */
export function mikes360PublicError(err: unknown, logLabel: string): string {
  if (err instanceof TenantAuthError) return err.message;
  if (isPickOneTenantError(err)) {
    if (typeof err === "string") return err;
    return PICK_ONE_TENANT;
  }
  console.error("[mikes-360/" + logLabel + "]", err);
  return INTERNAL_ERROR_MESSAGE;
}

export async function callGet(
  handler: (req: Request) => Promise<Response>,
  request: Request,
  path: string,
  filters: Mikes360Filters,
  extra?: Record<string, string | undefined>
): Promise<Mikes360Call> {
  try {
    const res = await handler(scopedRequest(request, path, filters, extra));
    const data = await res.json();
    if (!res.ok || (data && data.error)) {
      const raw = String((data && data.error) || "Request failed");
      if (res.status >= 500) return { ok: false, error: mikes360PublicError(raw, path), data: null };
      return { ok: false, error: raw, data: null };
    }
    return { ok: true, error: "", data: data };
  } catch (e: unknown) {
    return { ok: false, error: mikes360PublicError(e, path), data: null };
  }
}

export function firstText(rows: any[], keys: string[]) {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || {};
    for (let k = 0; k < keys.length; k++) {
      const value = text(row[keys[k]]);
      if (value && value !== "Unknown") return value;
    }
  }
  return "";
}

export function bucketSums(rows: any[], key: string, amountKey: string, order: string[]) {
  const sums: Record<string, number> = {};
  for (let i = 0; i < order.length; i++) sums[order[i]] = 0;
  for (let i = 0; i < rows.length; i++) {
    const label = text(rows[i] && rows[i][key]) || "Unknown";
    const amt = num(rows[i] && rows[i][amountKey]);
    sums[label] = (sums[label] || 0) + amt;
  }
  const out: { label: string; value: number }[] = [];
  for (let i = 0; i < order.length; i++) {
    out.push({ label: order[i], value: sums[order[i]] || 0 });
  }
  const known: Record<string, boolean> = {};
  for (let i = 0; i < order.length; i++) known[order[i]] = true;
  const extras = Object.keys(sums);
  for (let i = 0; i < extras.length; i++) {
    if (!known[extras[i]] && sums[extras[i]]) out.push({ label: extras[i], value: sums[extras[i]] });
  }
  return out;
}

export function openaiConfig(request: Request) {
  const oidc = request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN || "";
  const directKey = process.env.OPENAI_API_KEY || process.env.OPENAI_KEY || "";
  const gatewayKey = process.env.AI_GATEWAY_API_KEY || "";
  const key = directKey || gatewayKey || oidc;
  const useGateway = !directKey;
  const base = (
    process.env.OPENAI_BASE_URL ||
    (useGateway ? "https://ai-gateway.vercel.sh/v1" : "https://api.openai.com/v1")
  ).replace(/\/$/, "");
  const model = process.env.OPENAI_MODEL || (useGateway ? "openai/gpt-4o-mini" : "gpt-4o-mini");
  return { key: key, url: base + "/chat/completions", model: model };
}

export async function polish360Headline(request: Request, system: string, user: string) {
  const cfg = openaiConfig(request);
  if (!cfg.key) return { text: "", source: "rules" as const };
  try {
    const ac = new AbortController();
    const timer = setTimeout(function () {
      ac.abort();
    }, 4000);
    try {
      const res = await fetch(cfg.url, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + cfg.key,
          "Content-Type": "application/json",
        },
        signal: ac.signal,
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.2,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
      const data = await res.json();
      const textValue = String(
        (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || ""
      ).trim();
      if (!res.ok || !textValue) return { text: "", source: "rules" as const };
      return { text: textValue, source: "ai" as const };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { text: "", source: "rules" as const };
  }
}

export function sliceOf<T>(value: T | null, error: string) {
  return { ok: !error, error: error, data: value };
}
