/**
 * Test helpers for route-level salesman-scope checks.
 *
 * Do not enter ALS here. Handlers must establish scope themselves
 * (the production bug is enterWith inside getSessionTenant / requireApiTenant
 * being lost after await returns to the route).
 */

import { installLiveSessionTenantForTests } from "./activeSessionTenantState";

installLiveSessionTenantForTests();

export const FOREIGN_SALESMAN = "76";
export const OWN_SALESMEN = ["CT", "H"] as const;
export const SALESMAN_NONE = "__none__";

export type SqlCall = {
  strings: string[];
  values: unknown[];
};

export type SessionKind = "salesman" | "tenant_admin";

export function salesmanSessionUser(kind: SessionKind) {
  const isSalesman = kind === "salesman";
  return {
    userId: isSalesman ? "user-salesman-ct-h" : "user-tenant-admin",
    username: isSalesman ? "chris" : "admin",
    isMaster: false,
    forceDemo: false,
    tenantId: "11111111-1111-1111-1111-111111111111",
    tenantCompanyTag: "yb",
    tenantName: "Y&B",
    allowedTenantIds: ["11111111-1111-1111-1111-111111111111"],
    allowedTabs: null,
    allowedProducts: ["bi"],
    userType: isSalesman ? "salesman" : "tenant_admin",
    slsmanCodes: isSalesman ? ["CT", "H"] : [],
  };
}

export function salesmanSession(kind: SessionKind) {
  return { user: salesmanSessionUser(kind) };
}

export function routeRequest(path: string, query = "", init?: RequestInit) {
  const url = "http://local.test" + path + (query ? (query.charAt(0) === "?" ? query : "?" + query) : "");
  return new Request(url, init);
}

export function whyDownBody(entityId?: string, salesman?: string) {
  const whyDownContext: Record<string, unknown> = {
    kind: "bi-why-down",
    surface: "invoice-variance",
    metric: "invoice_sales",
    entityKind: "salesman",
  };
  if (entityId != null) whyDownContext.entityId = entityId;
  const body: Record<string, unknown> = {
    question: "Why is this down?",
    whyDownContext: whyDownContext,
  };
  if (salesman != null) body.salesman = salesman;
  return body;
}

const FILTER_SALESMEN = [
  { value: "CT", label: "Chris" },
  { value: "76", label: "Other" },
  { value: "H", label: "Hank" },
];

export function rowsForSql(sqlText: string, values?: unknown[]) {
  if (/FROM\s+public\.tenants/i.test(sqlText) && /active IS TRUE/i.test(sqlText) && /deleted_at IS NULL/i.test(sqlText)) {
    const id = String((values && values[0]) || "").trim();
    if (!id) return [];
    return [{ id: id, name: id, slug: null, company_tag: id, active: true }];
  }
  if (/slmn_name_full/.test(sqlText) || (/\bas value\b/i.test(sqlText) && /slsman/.test(sqlText))) {
    return FILTER_SALESMEN.slice();
  }
  return [];
}

export function createMockSql(calls: SqlCall[]) {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    if (typeof strings === "string") {
      calls.push({ strings: [strings], values: values });
      return Promise.resolve(rowsForSql(strings, values));
    }
    const parts = Array.from(strings);
    calls.push({ strings: parts, values: values });
    return Promise.resolve(rowsForSql(parts.join(""), values));
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

function isSalesmanSqlSlot(strings: string[], index: number) {
  const before = strings[index] || "";
  const after = strings[index + 1] || "";
  if (/prod\.line|price\.group/i.test(before + after)) return false;
  if (/^::text\s+IS NULL/i.test(after) && /slsman|slsmn/i.test(after)) return true;
  if (
    /^::text\s*,/.test(after) &&
    /string_to_array\s*\(\s*$/i.test(before) &&
    /slsman|slsmn/i.test(before)
  ) {
    return true;
  }
  return false;
}

/** Bindings that feed slsman / slsmn IN (string_to_array(...)) filters. */
export function salesmanSqlBindings(calls: SqlCall[]): Array<string | null> {
  const out: Array<string | null> = [];
  for (let c = 0; c < calls.length; c++) {
    const call = calls[c];
    for (let i = 0; i < call.values.length; i++) {
      if (!isSalesmanSqlSlot(call.strings, i)) continue;
      const value = call.values[i];
      out.push(value == null ? null : String(value));
    }
  }
  return out;
}

export function salesmanCodesInSql(calls: SqlCall[]): string[] {
  const codes: string[] = [];
  const bindings = salesmanSqlBindings(calls);
  for (let i = 0; i < bindings.length; i++) {
    const csv = bindings[i];
    if (csv == null || csv === "") continue;
    const parts = csv.split(",");
    for (let p = 0; p < parts.length; p++) {
      const code = parts[p].trim();
      if (!code || codes.indexOf(code) >= 0) continue;
      codes.push(code);
    }
  }
  return codes;
}

export function anySqlValueHasCode(calls: SqlCall[], code: string) {
  const needle = String(code).trim().toLowerCase();
  for (let c = 0; c < calls.length; c++) {
    const values = calls[c].values;
    for (let i = 0; i < values.length; i++) {
      const value = values[i];
      if (value == null) continue;
      const parts = String(value).split(",");
      for (let p = 0; p < parts.length; p++) {
        if (parts[p].trim().toLowerCase() === needle) return true;
      }
    }
  }
  return false;
}

export function uniqueCsv(values: Array<string | null>): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const raw = values[i] == null ? "" : String(values[i]);
    if (out.indexOf(raw) >= 0) continue;
    out.push(raw);
  }
  return out;
}

export async function readHandlerResponse(res: Response) {
  const ctype = String(res.headers.get("content-type") || "").toLowerCase();
  if (ctype.indexOf("json") >= 0) {
    return { status: res.status, body: await res.json() };
  }
  return { status: res.status, body: await res.text() };
}

export function optionValues(body: any): string[] {
  if (body && Array.isArray(body.salesmanOptions)) {
    return body.salesmanOptions.map(function (row: { value?: unknown }) {
      return String((row && row.value) || "").trim();
    }).filter(Boolean);
  }
  if (body && Array.isArray(body.salesmen)) {
    return body.salesmen.map(function (row: unknown) {
      return String(row || "").trim();
    }).filter(Boolean);
  }
  return [];
}

export function installOpenAiFallbackFetch() {
  const original = globalThis.fetch;
  globalThis.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    const url = String(input && typeof input === "object" && "url" in input ? (input as Request).url : input);
    if (/openai|ai-gateway\.vercel\.sh/i.test(url)) {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "", tool_calls: null } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (typeof original === "function") {
      return original(input as any, init);
    }
    throw new Error("fetch not available for " + url);
  } as typeof fetch;
  return function restore() {
    globalThis.fetch = original;
  };
}
