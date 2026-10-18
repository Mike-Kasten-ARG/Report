/**
 * Wave 1 query helpers. Builds neon-safe fragments from Coder 2's TenantScope
 * SQL helpers. Do not hand-roll salesman predicates — always salesmanPredicateSql.
 */
import {
  buildTenantScope,
  nteTenantInSql,
  salesmanPredicateSql,
  type TenantScope,
} from "./tenant-scope";

export function scopeFromCompanyTag(companyTag: string | null, fallback?: TenantScope | null): TenantScope {
  if (fallback) return fallback;
  const tag = String(companyTag || "").trim();
  if (!tag) {
    return buildTenantScope({
      tenants: [{ id: "none", tag: "none", name: "none" }],
      mode: "single",
    });
  }
  return buildTenantScope({
    tenants: [{ id: tag, tag: tag, name: tag }],
    mode: "single",
  });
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

export function nteScopeFrag(alias: string, scope: TenantScope): SqlFrag {
  const values: unknown[] = [scope.tenantTags];
  const tenant = nteTenantInSql(alias, "$1");
  const salesman = salesmanPredicateSql(alias, scope, values);
  return { __sqlFrag: true, text: tenant + " AND " + salesman, values: values };
}

export function salesmanFrag(alias: string, scope: TenantScope): SqlFrag {
  const values: unknown[] = [];
  const text = salesmanPredicateSql(alias, scope, values);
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
  (query: string, params: unknown[]): Promise<unknown>;
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown>;
};

export function scopedSql(sql: NeonSql) {
  return function (strings: TemplateStringsArray, ...raw: unknown[]) {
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
