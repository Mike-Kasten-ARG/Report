/**
 * Wave 1 query helpers. Builds neon-safe fragments from Coder 2's TenantScope
 * SQL helpers. Do not hand-roll salesman predicates — always salesmanPredicateSql.
 */
import { TenantAuthError } from "./auth/sessionTenant";
import {
  EMPTY_TENANT_SCOPE,
  assertSalesmanAliasNotDetail,
  nteTenantInSql,
  salesmanPredicateSql,
  type TenantScope,
} from "./tenant-scope";

/** Scope is required. Missing/empty throws — never invent an unrestricted companyTag scope. */
export function requireTenantScope(scope: TenantScope | null | undefined): TenantScope {
  if (!scope || !Array.isArray(scope.tenants) || scope.tenants.length < 1) {
    throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  }
  return scope;
}

export type SqlFrag = {
  readonly __sqlFrag: true;
  text: string;
  values: unknown[];
};

function remapPlaceholders(text: string, offset: number): string {
  return text.replace(/\$(\d+)/g, function (_m, n) {
    return "$" + (Number(n) + offset);
  });
}

export type NteScopeSalesman = false | { alias?: string; column?: string };

/**
 * Tenant IN on `alias`, plus salesman EXISTS on a header/AR alias when needed.
 * Pass false (or nteTenantFrag) for tables with no salesman column (invoice_d,
 * ddim, AP, inventory). Default salesman column is slsman; open AR uses slsmn.
 */
export function nteScopeFrag(alias: string, scope: TenantScope, salesman?: NteScopeSalesman): SqlFrag {
  const values: unknown[] = [scope.tenantTags];
  const tenant = nteTenantInSql(alias, "$1");
  if (salesman === false) {
    return { __sqlFrag: true, text: tenant, values: values };
  }
  assertSalesmanAliasNotDetail(alias);
  const salesmanAlias = salesman && salesman.alias ? salesman.alias : alias;
  assertSalesmanAliasNotDetail(salesmanAlias);
  const column = salesman && salesman.column ? salesman.column : "slsman";
  const pred = salesmanPredicateSql(salesmanAlias, scope, values, column);
  if (!pred) return { __sqlFrag: true, text: tenant, values: values };
  return { __sqlFrag: true, text: tenant + " AND " + pred, values: values };
}

/** Tenant filter only — no salesman predicate. */
export function nteTenantFrag(alias: string, scope: TenantScope): SqlFrag {
  return nteScopeFrag(alias, scope, false);
}

export function salesmanFrag(alias: string, scope: TenantScope, column?: string): SqlFrag {
  assertSalesmanAliasNotDetail(alias);
  const values: unknown[] = [];
  const text = salesmanPredicateSql(alias, scope, values, column);
  return { __sqlFrag: true, text: text, values: values };
}

export function tenantQualifiedCustSql(alias: string): string {
  return "TRIM(" + alias + ".tenant_id::text) || '|' || NULLIF(TRIM(" + alias + ".cust_num), '')";
}

export function tenantNameForTag(scope: TenantScope, tag: string): string {
  const wanted = String(tag || "").trim();
  for (let i = 0; i < scope.tenants.length; i++) {
    if (scope.tenants[i].tag === wanted) return scope.tenants[i].name || wanted;
  }
  return wanted;
}

export function attachTenantFields(
  scope: TenantScope,
  tag: string,
  row: Record<string, unknown>
): Record<string, unknown> {
  if (scope.mode !== "combined") return row;
  const tenantTag = String(tag || "").trim();
  return Object.assign({}, row, {
    tenantTag: tenantTag,
    tenant: tenantNameForTag(scope, tenantTag),
  });
}

type NeonSql = {
  (query: string, params: unknown[]): Promise<any>;
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<any>;
};

export function scopedSql(sql: NeonSql) {
  return function (strings: TemplateStringsArray, ...raw: unknown[]): Promise<any> {
    const outParts: string[] = [strings[0] || ""];
    const values: unknown[] = [];
    for (let i = 0; i < raw.length; i++) {
      const v = raw[i];
      const trailing = strings[i + 1] || "";
      if (v && typeof v === "object" && (v as SqlFrag).__sqlFrag) {
        const frag = v as SqlFrag;
        const text = remapPlaceholders(frag.text, 0);
        const re = /\$(\d+)/g;
        let last = 0;
        let acc = outParts[outParts.length - 1];
        let m: RegExpExecArray | null;
        while ((m = re.exec(text))) {
          acc += text.slice(last, m.index);
          outParts[outParts.length - 1] = acc;
          values.push(frag.values[Number(m[1]) - 1]);
          outParts.push("");
          acc = "";
          last = m.index + m[0].length;
        }
        outParts[outParts.length - 1] = acc + text.slice(last) + trailing;
      } else {
        values.push(v);
        outParts.push(trailing);
      }
    }
    const tpl = outParts as unknown as TemplateStringsArray;
    Object.defineProperty(tpl, "raw", { value: outParts.slice() });
    return sql(tpl, ...values);
  };
}

export type InvoiceKpiTotals = {
  invoiceCount: number;
  totalRevenue: number;
  totalGp: number;
  activeCustomers: number;
};

export function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function recomputedMarginPct(totalGp: number, totalRevenue: number): number {
  if (totalRevenue <= 0) return 0;
  return Math.round((totalGp / totalRevenue) * 10000) / 100;
}

export function recomputedAvgInvoice(totalRevenue: number, invoiceCount: number): number {
  if (invoiceCount <= 0) return 0;
  return Math.round((totalRevenue / invoiceCount) * 100) / 100;
}

export function kpiFromTotals(totals: InvoiceKpiTotals) {
  return {
    invoiceCount: totals.invoiceCount,
    totalRevenue: totals.totalRevenue,
    totalGp: totals.totalGp,
    activeCustomers: totals.activeCustomers,
    grossProfitPct: recomputedMarginPct(totals.totalGp, totals.totalRevenue),
    avgInvoiceValue: recomputedAvgInvoice(totals.totalRevenue, totals.invoiceCount),
  };
}

/** Combined == sum of additive fields; ratios recomputed; customers already tenant-qualified. */
export function combineInvoiceKpis(parts: InvoiceKpiTotals[]) {
  const sum: InvoiceKpiTotals = { invoiceCount: 0, totalRevenue: 0, totalGp: 0, activeCustomers: 0 };
  for (let i = 0; i < parts.length; i++) {
    sum.invoiceCount += parts[i].invoiceCount;
    sum.totalRevenue += parts[i].totalRevenue;
    sum.totalGp += parts[i].totalGp;
    sum.activeCustomers += parts[i].activeCustomers;
  }
  sum.totalRevenue = roundMoney(sum.totalRevenue);
  sum.totalGp = roundMoney(sum.totalGp);
  return kpiFromTotals(sum);
}
