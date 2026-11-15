import { getSql } from "../db";
import { clampRate, parseReturnsQuery, TOP_N } from "../returnsQuery";
import { querySalesmanScope, requireApiTenantScope } from "../tenant-scope";
import { resolveScopedTenantTags } from "../tenantScopeQuery";
import { isReturnsWhatIfKind, roundMoney, type WhatIfScenario } from "./apply";
import { whatIfLabel } from "./scenario";

export type ReturnsMix = {
  topProducts: string[];
  topProductSales: number;
  totalReturnSales: number;
  totalGrossSales: number;
  bookRate: number;
  worstBranch: string;
  worstBranchSales: number;
  company: string;
  companyReturnSales: number;
  companySales: number;
  cappedKeep: number | null;
};

export type ReturnsWhatIfScales = {
  scenario: WhatIfScenario;
  returnsMix?: ReturnsMix | null;
};

function clipKeep(n: number) {
  if (!Number.isFinite(n) || n < 0) return 0;
  return n > 1 ? 1 : n;
}

function num(value: unknown) {
  return Number(value) || 0;
}

function text(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function lower(value: unknown) {
  return text(value).toLowerCase();
}

function namesMatch(row: any, needle: string) {
  const want = needle.toLowerCase();
  if (!want) return false;
  const fields = [row.customer, row.cust, row.custNum, row.label, row.name, row.company, row.title];
  for (let i = 0; i < fields.length; i++) {
    const have = lower(fields[i]);
    if (have && (have === want || have.indexOf(want) >= 0 || want.indexOf(have) >= 0)) return true;
  }
  return false;
}

export function emptyReturnsMix(): ReturnsMix {
  return {
    topProducts: [],
    topProductSales: 0,
    totalReturnSales: 0,
    totalGrossSales: 0,
    bookRate: 0,
    worstBranch: "",
    worstBranchSales: 0,
    company: "",
    companyReturnSales: 0,
    companySales: 0,
    cappedKeep: null,
  };
}

function productKey(row: any) {
  return text(row.product || row.label || row.prod || row.title || "");
}

function returnDollars(row: any) {
  if (!row) return 0;
  if (row.returnSales != null) return num(row.returnSales);
  if (row.value != null) return num(row.value);
  if (row.sales != null && (row.qty < 0 || row.absQty > 0)) return Math.abs(num(row.sales));
  return num(row.sales);
}

function hasRateFields(row: any) {
  return row && (row.returnSales != null || row.pctOfSales != null);
}

export function mixFromPayload(data: any): ReturnsMix {
  const mix = emptyReturnsMix();
  const kpis = data && data.kpis ? data.kpis : {};
  const totals = data && data.totals ? data.totals : {};
  mix.totalReturnSales = num(kpis.returnSales != null ? kpis.returnSales : totals.returnSales);
  mix.totalGrossSales = num(kpis.grossSales != null ? kpis.grossSales : totals.grossSales);
  if (kpis.pctOfSales != null) mix.bookRate = num(kpis.pctOfSales);
  else if (mix.totalGrossSales > 0) mix.bookRate = mix.totalReturnSales / mix.totalGrossSales;

  const topProducts = Array.isArray(data && data.topProducts) ? data.topProducts : [];
  if (topProducts.length) {
    const n = Math.min(TOP_N, topProducts.length);
    for (let i = 0; i < n; i++) {
      mix.topProducts.push(productKey(topProducts[i]));
      mix.topProductSales += returnDollars(topProducts[i]);
    }
  }

  const rows = Array.isArray(data && data.rows) ? data.rows : [];
  if (!mix.topProducts.length) {
    const ranked = rows.slice().sort(function (a: any, b: any) {
      return returnDollars(b) - returnDollars(a);
    });
    const n = Math.min(TOP_N, ranked.length);
    for (let i = 0; i < n; i++) {
      const key = productKey(ranked[i]);
      if (!key) continue;
      mix.topProducts.push(key);
      mix.topProductSales += returnDollars(ranked[i]);
    }
  }

  if (!mix.totalReturnSales && rows.length) {
    let ret = 0;
    let gross = 0;
    for (let i = 0; i < rows.length; i++) {
      ret += num(rows[i].returnSales);
      gross += num(rows[i].sales);
    }
    mix.totalReturnSales = ret;
    if (!mix.totalGrossSales) mix.totalGrossSales = gross;
    if (!mix.bookRate && gross > 0) mix.bookRate = ret / gross;
  }

  const branchTotals: Record<string, number> = {};
  for (let i = 0; i < rows.length; i++) {
    const branch = text(rows[i].branch);
    if (!branch) continue;
    const dollars = Math.abs(num(rows[i].sales != null ? rows[i].sales : rows[i].returnSales));
    branchTotals[branch] = (branchTotals[branch] || 0) + dollars;
  }
  let worst = "";
  let worstSales = 0;
  const branches = Object.keys(branchTotals);
  for (let i = 0; i < branches.length; i++) {
    if (branchTotals[branches[i]] > worstSales) {
      worst = branches[i];
      worstSales = branchTotals[branches[i]];
    }
  }
  mix.worstBranch = worst;
  mix.worstBranchSales = worstSales;
  return mix;
}

function capKeepFromRows(rows: any[], cap: number) {
  if (!Array.isArray(rows) || !rows.length) return null;
  let total = 0;
  let next = 0;
  let saw = false;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!hasRateFields(row)) continue;
    const ret = num(row.returnSales);
    const sales = num(row.sales);
    if (!(ret > 0)) continue;
    saw = true;
    total += ret;
    if (sales > 0 && ret / sales > cap) next += cap * sales;
    else next += ret;
  }
  if (!saw || !(total > 0)) return null;
  return clipKeep(next / total);
}

function fillCompanyFromRows(mix: ReturnsMix, rows: any[], name: string) {
  if (!name || !Array.isArray(rows)) return;
  for (let i = 0; i < rows.length; i++) {
    if (!namesMatch(rows[i], name)) continue;
    mix.company = name;
    mix.companyReturnSales = num(rows[i].returnSales != null ? rows[i].returnSales : rows[i].value);
    mix.companySales = num(rows[i].sales);
    return;
  }
}

function mixFor(data: any, scales: ReturnsWhatIfScales) {
  const mix = Object.assign({}, emptyReturnsMix(), mixFromPayload(data), scales.returnsMix || {});
  const scenario = scales.scenario;
  if (scenario.kind === "ret-company-avg" && scenario.name) {
    mix.company = scenario.name;
    fillCompanyFromRows(mix, data && data.rows, scenario.name);
    fillCompanyFromRows(mix, data && data.topCustomers, scenario.name);
  }
  if (scenario.kind === "ret-cap-rate") {
    const fromRows = capKeepFromRows(data && data.rows, scenario.amount / 100);
    if (fromRows != null) mix.cappedKeep = fromRows;
  }
  return mix;
}

export function returnsUniformKeep(scenario: WhatIfScenario) {
  if (scenario.kind !== "ret-pct") return 1;
  const keep = 1 + scenario.amount / 100;
  if (!Number.isFinite(keep) || keep < 0) return 0;
  return keep;
}

function topProductSet(mix?: ReturnsMix | null) {
  const set: Record<string, boolean> = {};
  const list = mix && mix.topProducts ? mix.topProducts : [];
  for (let i = 0; i < list.length; i++) set[list[i].toLowerCase()] = true;
  return set;
}

export function returnsRowKeep(row: any, scenario: WhatIfScenario, mix?: ReturnsMix | null) {
  const kind = scenario.kind;
  if (kind === "ret-pct") return returnsUniformKeep(scenario);
  if (kind === "ret-top-products") {
    const products = topProductSet(mix);
    const key = productKey(row).toLowerCase();
    if (key && products[key]) return clipKeep(1 - scenario.amount / 100);
    return 1;
  }
  if (kind === "ret-cap-rate") {
    if (!hasRateFields(row)) return 1;
    const cap = scenario.amount / 100;
    const sales = num(row.sales);
    const ret = num(row.returnSales);
    const rate = row.pctOfSales != null ? num(row.pctOfSales) : sales > 0 ? ret / sales : 0;
    if (!(rate > cap) || !(ret > 0)) return 1;
    const target = cap * sales;
    return clipKeep(target / ret);
  }
  if (kind === "ret-company-avg") {
    const needle = text((mix && mix.company) || scenario.name);
    if (!needle || !namesMatch(row, needle)) return 1;
    const sales = num(row.sales) || (mix && mix.companySales) || 0;
    const ret = num(row.returnSales) || (mix && mix.companyReturnSales) || 0;
    const book = mix && mix.bookRate > 0 ? mix.bookRate : 0;
    if (!(ret > 0) || !(sales > 0) || !(book > 0)) return 1;
    const target = book * sales;
    if (target >= ret) return 1;
    return clipKeep(target / ret);
  }
  if (kind === "ret-worst-branch") {
    const worst = lower((mix && mix.worstBranch) || "");
    const branch = lower(row.branch);
    if (worst && branch && branch === worst) return clipKeep(1 - scenario.amount / 100);
    return 1;
  }
  return 1;
}

export function returnsBookKeep(scenario: WhatIfScenario, mix?: ReturnsMix | null) {
  if (scenario.kind === "ret-pct") return returnsUniformKeep(scenario);
  const total = mix && mix.totalReturnSales > 0 ? mix.totalReturnSales : 0;
  if (scenario.kind === "ret-top-products") {
    if (!(total > 0)) return 1;
    const share = mix ? mix.topProductSales / total : 0;
    return clipKeep(1 - (scenario.amount / 100) * share);
  }
  if (scenario.kind === "ret-cap-rate") {
    if (mix && mix.cappedKeep != null) return clipKeep(mix.cappedKeep);
    const cap = scenario.amount / 100;
    const rate = mix ? mix.bookRate : 0;
    if (!(rate > cap) || !(rate > 0)) return 1;
    return clipKeep(cap / rate);
  }
  if (scenario.kind === "ret-company-avg") {
    if (!(total > 0) || !mix) return 1;
    const sales = mix.companySales;
    const ret = mix.companyReturnSales;
    if (!(ret > 0) || !(sales > 0) || !(mix.bookRate > 0)) return 1;
    const target = mix.bookRate * sales;
    const next = total - ret + Math.min(ret, target);
    return clipKeep(next / total);
  }
  if (scenario.kind === "ret-worst-branch") {
    if (!(total > 0) || !mix || !(mix.worstBranchSales > 0)) return 1;
    const drop = mix.worstBranchSales * (scenario.amount / 100);
    return clipKeep((total - drop) / total);
  }
  return 1;
}

function scaleKeep(value: number, keep: number) {
  return roundMoney(num(value) * keep);
}

function usedRowKeep(row: any, scenario: WhatIfScenario, mix: ReturnsMix | null | undefined, bookKeep: number) {
  const rowKeep = returnsRowKeep(row, scenario, mix);
  if (scenario.kind === "ret-pct") return rowKeep;
  if (scenario.kind === "ret-cap-rate" && !hasRateFields(row)) return bookKeep;
  return rowKeep;
}

function scaleReturnFields(row: any, bookKeep: number, scenario: WhatIfScenario, mix?: ReturnsMix | null) {
  if (!row) return row;
  const next = Object.assign({}, row);
  const used = usedRowKeep(row, scenario, mix, bookKeep);
  if (row.returnSales != null) next.returnSales = scaleKeep(row.returnSales, used);
  if (row.returnQty != null) next.returnQty = roundMoney(num(row.returnQty) * used);
  if (row.returnGp != null) next.returnGp = scaleKeep(row.returnGp, used);
  if (row.lineCount != null) next.lineCount = Math.round(num(row.lineCount) * used);
  if (row.value != null) next.value = scaleKeep(row.value, used);
  if (row.absQty != null) next.absQty = roundMoney(num(row.absQty) * used);
  if (row.qty != null && num(row.qty) < 0) next.qty = roundMoney(num(row.qty) * used);
  if (row.sales != null && (row.returnSales != null || num(row.qty) < 0 || row.absQty != null)) {
    if (row.returnSales == null) next.sales = scaleKeep(Math.abs(num(row.sales)), used) * (num(row.sales) < 0 ? -1 : 1);
  }
  if (row.gp != null && (row.returnSales != null || num(row.qty) < 0)) next.gp = scaleKeep(row.gp, used);
  const sales = num(next.sales != null ? next.sales : row.sales);
  const ret = num(next.returnSales != null ? next.returnSales : row.returnSales);
  if (row.pctOfSales != null || (row.returnSales != null && row.sales != null)) {
    next.pctOfSales = clampRate(ret, sales);
  }
  return next;
}

function scaleKpis(kpis: any, keep: number) {
  if (!kpis) return kpis;
  const returnSales = scaleKeep(kpis.returnSales, keep);
  const grossSales = num(kpis.grossSales);
  return Object.assign({}, kpis, {
    returnSales: returnSales,
    returnQty: roundMoney(num(kpis.returnQty) * keep),
    returnGp: scaleKeep(kpis.returnGp, keep),
    returnLines: Math.round(num(kpis.returnLines) * keep),
    pctOfSales: clampRate(returnSales, grossSales),
  });
}

function noteFor(scenario: WhatIfScenario) {
  return whatIfLabel(scenario) + ". These amounts are the what-if, not the original returns.";
}

export function restatesReturnsBook(scenario: WhatIfScenario) {
  return isReturnsWhatIfKind(scenario.kind);
}

export function restateReturnsOverview(data: any, scales: ReturnsWhatIfScales) {
  if (!data || !data.kpis) return data;
  if (!restatesReturnsBook(scales.scenario)) return data;
  const mix = mixFor(data, scales);
  const keep = returnsBookKeep(scales.scenario, mix);
  const kpis = scaleKpis(data.kpis, keep);
  const monthly = Array.isArray(data.monthly)
    ? data.monthly.map(function (row: any) {
        return Object.assign({}, row, { current: scaleKeep(row.current, keep) });
      })
    : data.monthly;
  const topCustomers = Array.isArray(data.topCustomers)
    ? data.topCustomers.map(function (row: any) {
        return scaleReturnFields(row, keep, scales.scenario, mix);
      })
    : data.topCustomers;
  const topProducts = Array.isArray(data.topProducts)
    ? data.topProducts.map(function (row: any) {
        return scaleReturnFields(row, keep, scales.scenario, mix);
      })
    : data.topProducts;
  const needsAttention = Array.isArray(data.needsAttention)
    ? data.needsAttention.map(function (row: any) {
        return scaleReturnFields(row, keep, scales.scenario, mix);
      })
    : data.needsAttention;
  return Object.assign({}, data, {
    kpis: kpis,
    monthly: monthly,
    topCustomers: topCustomers,
    topProducts: topProducts,
    needsAttention: needsAttention,
    note: noteFor(scales.scenario),
  });
}

export function restateReturnsCustomers(data: any, scales: ReturnsWhatIfScales) {
  if (!data) return data;
  if (!restatesReturnsBook(scales.scenario)) return data;
  const mix = mixFor(data, scales);
  const rows = Array.isArray(data.rows)
    ? data.rows.map(function (row: any) {
        return scaleReturnFields(row, 1, scales.scenario, mix);
      })
    : data.rows;
  return Object.assign({}, data, { rows: rows, note: noteFor(scales.scenario) });
}

export function restateReturnsProducts(data: any, scales: ReturnsWhatIfScales) {
  if (!data) return data;
  if (!restatesReturnsBook(scales.scenario)) return data;
  const mix = mixFor(data, scales);
  const keep = returnsBookKeep(scales.scenario, mix);
  const rows = Array.isArray(data.rows)
    ? data.rows.map(function (row: any) {
        return scaleReturnFields(row, keep, scales.scenario, mix);
      })
    : data.rows;
  return Object.assign({}, data, { rows: rows, note: noteFor(scales.scenario) });
}

export function restateReturnsLines(data: any, scales: ReturnsWhatIfScales) {
  if (!data) return data;
  if (!restatesReturnsBook(scales.scenario)) return data;
  const mix = mixFor(data, scales);
  const keep = returnsBookKeep(scales.scenario, mix);
  const rows = Array.isArray(data.rows)
    ? data.rows.map(function (row: any) {
        return scaleReturnFields(row, keep, scales.scenario, mix);
      })
    : data.rows;
  const totals = data.totals ? scaleKpis(data.totals, keep) : data.totals;
  return Object.assign({}, data, { rows: rows, totals: totals, note: noteFor(scales.scenario) });
}

export function restateReturnsDrilldown(data: any, scales: ReturnsWhatIfScales) {
  if (!data) return data;
  if (!restatesReturnsBook(scales.scenario)) return data;
  const mix = mixFor(data, scales);
  const keep = returnsBookKeep(scales.scenario, mix);
  const rows = Array.isArray(data.rows)
    ? data.rows.map(function (row: any) {
        return scaleReturnFields(row, keep, scales.scenario, mix);
      })
    : data.rows;
  const totals = data.totals ? Object.assign({}, data.totals) : data.totals;
  if (totals) {
    if (totals.revenue != null) totals.revenue = scaleKeep(totals.revenue, keep);
    if (totals.sales != null) totals.sales = scaleKeep(totals.sales, keep);
    if (totals.returnSales != null) totals.returnSales = scaleKeep(totals.returnSales, keep);
    if (totals.gp != null) totals.gp = scaleKeep(totals.gp, keep);
  }
  return Object.assign({}, data, { rows: rows, totals: totals, note: noteFor(scales.scenario) });
}

export async function loadReturnsSqlMix(request: Request, scenario: WhatIfScenario): Promise<ReturnsMix | null> {
  if (!isReturnsWhatIfKind(scenario.kind) || scenario.kind === "ret-pct") return null;
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return null;
    const scope = scoped.scope;
    const q = parseReturnsQuery(request, querySalesmanScope(scope));
    const tenantTags = resolveScopedTenantTags({
      companyTag: scope.primary.tag,
      tenantTags: scope.tenantTags,
      tenantScope: { tenantTags: scope.tenantTags },
    });
    const sql = getSql() as any;
    const company = scenario.kind === "ret-company-avg" ? text(scenario.name) : "";
    const cap = scenario.kind === "ret-cap-rate" ? scenario.amount / 100 : 0;
    const rows = await sql`
      WITH lines AS (
        SELECT
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
          COALESCE(NULLIF(TRIM(h.cust_num), ''), '') as cust_num,
          COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
          COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) as qty,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as ext
        FROM public.nte_invoice_h h
        INNER JOIN public.nte_invoice_d d
          ON d."INVOICE#" = h.invoice_num AND TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)
          AND UPPER(RIGHT(TRIM(h.invoice_num), 1)) <> 'V'
          AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        WHERE 1=1
          AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          AND h.inv_date IS NOT NULL
          AND (${q.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${q.startDate}::date AND ${q.endDate}::date)
          AND (${q.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.salesman}::text, ',')) AS x))
          AND (${q.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${q.branch})
          AND (${q.productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.productLine}::text, ',')) AS x))
          AND (${q.priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${q.priceGroup}::text, ',')) AS x))
      )
      SELECT kind, label, sales, extra
      FROM (
        SELECT
          'kpi'::text as kind,
          ''::text as label,
          COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0), 0) as sales,
          COALESCE(SUM(ext) FILTER (WHERE qty > 0), 0) as extra
        FROM lines
        UNION ALL
        SELECT * FROM (
          SELECT 'prod'::text, product, COALESCE(SUM(ABS(ext)), 0), 0::numeric
          FROM lines
          WHERE qty < 0
          GROUP BY product
          ORDER BY 3 DESC NULLS LAST
          LIMIT ${TOP_N}
        ) top_prod
        UNION ALL
        SELECT * FROM (
          SELECT 'branch'::text, branch, COALESCE(SUM(ABS(ext)), 0), 0::numeric
          FROM lines
          WHERE qty < 0
          GROUP BY branch
          ORDER BY 3 DESC NULLS LAST
          LIMIT 1
        ) worst_branch
        UNION ALL
        SELECT
          'company'::text,
          MAX(customer),
          COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0), 0),
          COALESCE(SUM(ext) FILTER (WHERE qty > 0), 0)
        FROM lines
        WHERE ${company}::text <> ''
          AND (
            LOWER(customer) LIKE '%' || LOWER(${company}) || '%'
            OR LOWER(cust_num) = LOWER(${company})
          )
        UNION ALL
        SELECT
          'cap'::text,
          ''::text,
          COALESCE(SUM(ret), 0),
          COALESCE(SUM(CASE
            WHEN ${cap}::numeric > 0 AND sales > 0 AND ret / sales > ${cap} THEN ${cap} * sales
            ELSE ret
          END), 0)
        FROM (
          SELECT
            COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0), 0) as ret,
            COALESCE(SUM(ext) FILTER (WHERE qty > 0), 0) as sales
          FROM lines
          GROUP BY customer
        ) cust
      ) x
    `;
    const mix = emptyReturnsMix();
    for (let i = 0; i < (rows || []).length; i++) {
      const row = rows[i];
      const kind = String(row.kind || "");
      if (kind === "kpi") {
        mix.totalReturnSales = num(row.sales);
        mix.totalGrossSales = num(row.extra);
        mix.bookRate = mix.totalGrossSales > 0 ? mix.totalReturnSales / mix.totalGrossSales : 0;
      } else if (kind === "prod") {
        mix.topProducts.push(text(row.label));
        mix.topProductSales += num(row.sales);
      } else if (kind === "branch") {
        mix.worstBranch = text(row.label);
        mix.worstBranchSales = num(row.sales);
      } else if (kind === "company" && company) {
        mix.company = company || text(row.label);
        mix.companyReturnSales = num(row.sales);
        mix.companySales = num(row.extra);
      } else if (kind === "cap" && cap > 0) {
        const total = num(row.sales);
        const next = num(row.extra);
        mix.cappedKeep = total > 0 ? clipKeep(next / total) : 1;
      }
    }
    return mix;
  } catch {
    return null;
  }
}
