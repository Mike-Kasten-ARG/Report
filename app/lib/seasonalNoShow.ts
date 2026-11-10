import { getSql } from "./db";
import type { TenantScope } from "./tenant-scope";
import { attachTenantFields, nteScopeFrag, nteTenantFrag, scopedSql } from "./scope-sql";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** How many earlier years of this month form the pattern. */
export const PATTERN_SEASONS = 2;

export type SeasonStatus = "open" | "closed" | "not_started";

export type PatternSeason = {
  year: number;
  start: string;
  end: string;
  label: string;
};

export type SeasonWindow = {
  status: SeasonStatus;
  year: number;
  month: number;
  throughDay: number;
  seasonName: string;
  thisSeason: string;
  patternSeasons: PatternSeason[];
  patternLabels: string;
  definition: string;
};

export type PatternRow = {
  seasons: number;
  priorSales: number;
  thisSales: number;
};

export type CustomerPattern = PatternRow & {
  customer: string;
  name: string;
  salesman: string;
  salesmanCode: string;
  branch: string;
  predictedSales: number;
  lastInvoice: string | null;
};

export type ProductPattern = PatternRow & {
  product: string;
  description: string;
  predictedSales: number;
};

export type SeasonalSummary = {
  customerPatterns: number;
  customerPredicted: number;
  customerPredictedDollars: number;
  customerReturned: number;
  productPatterns: number;
  productPredicted: number;
  productPredictedDollars: number;
  productReturned: number;
};

export type SeasonalNoShowResult = {
  window: SeasonWindow;
  summary: SeasonalSummary;
  customers: CustomerPattern[];
  products: ProductPattern[];
  salesmanScoped: boolean;
};

export function tenantScopeRestrictsSalesman(scope: TenantScope | null | undefined): boolean {
  if (!scope || !scope.salesmanByTenant) return false;
  const tags = scope.tenantTags || [];
  for (let i = 0; i < tags.length; i++) {
    if (Array.isArray(scope.salesmanByTenant[tags[i]])) return true;
  }
  return false;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoDay(year: number, month: number, day: number) {
  const max = lastDayOfMonth(year, month);
  const clamped = day > max ? max : day < 1 ? 1 : day;
  return year + "-" + pad2(month) + "-" + pad2(clamped);
}

function ordinal(n: number) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return String(n) + "th";
  const last = n % 10;
  if (last === 1) return String(n) + "st";
  if (last === 2) return String(n) + "nd";
  if (last === 3) return String(n) + "rd";
  return String(n) + "th";
}

function asOfParts(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const num = function (type: string) {
    const part = parts.filter(function (row) {
      return row.type === type;
    })[0];
    return parseInt(part ? part.value : "0", 10);
  };
  return { year: num("year"), month: num("month"), day: num("day") };
}

function joinLabels(labels: string[]) {
  if (labels.length <= 1) return labels[0] || "";
  if (labels.length === 2) return labels[0] + " and " + labels[1];
  return labels.slice(0, -1).join(", ") + ", and " + labels[labels.length - 1];
}

/** A season is one calendar month. The pattern is that same month in earlier years. */
export function seasonWindow(year: number | null, month: number | null, now = new Date()): SeasonWindow {
  const asOf = asOfParts(now);
  const compareYear = year && year >= 1900 && year <= 2100 ? year : asOf.year;
  const compareMonth = month && month >= 1 && month <= 12 ? month : asOf.month;
  const seasonName = MONTHS[compareMonth - 1] || "Month";
  const monthLast = lastDayOfMonth(compareYear, compareMonth);
  const notStarted =
    compareYear > asOf.year || (compareYear === asOf.year && compareMonth > asOf.month);
  const closed =
    compareYear < asOf.year || (compareYear === asOf.year && compareMonth < asOf.month);
  const status: SeasonStatus = notStarted ? "not_started" : closed ? "closed" : "open";
  const throughDay = status === "open" ? asOf.day : status === "closed" ? monthLast : 0;
  const thisSeason = seasonName + " " + String(compareYear);
  const patternSeasons: PatternSeason[] = [];
  for (let back = 1; back <= PATTERN_SEASONS; back++) {
    const patternYear = compareYear - back;
    const endDay = throughDay || lastDayOfMonth(patternYear, compareMonth);
    patternSeasons.push({
      year: patternYear,
      start: isoDay(patternYear, compareMonth, 1),
      end: isoDay(patternYear, compareMonth, endDay),
      label: seasonName + " " + String(patternYear),
    });
  }
  const patternLabels = joinLabels(
    patternSeasons.map(function (row) {
      return row.label;
    })
  );
  const daySpan =
    throughDay > 0 ? seasonName + " 1–" + String(throughDay) : seasonName;
  let definition =
    "Season on this screen: " +
    seasonName +
    ". " +
    thisSeason +
    " has not started.";
  if (status === "closed") {
    definition =
      "Season on this screen: " +
      seasonName +
      ". This season is " +
      thisSeason +
      ", and the month is closed. These are the misses: customers and products that had merchandise sales in both " +
      patternLabels +
      " and did not invoice in " +
      thisSeason +
      ".";
  } else if (status === "open") {
    definition =
      "Season on this screen: " +
      seasonName +
      ". This season is " +
      thisSeason +
      ", open through the " +
      ordinal(throughDay) +
      ". These are the misses: customers and products that had merchandise sales in both " +
      patternLabels +
      " (" +
      daySpan +
      " in each year) and have no invoice in this " +
      seasonName +
      ".";
  }
  return {
    status: status,
    year: compareYear,
    month: compareMonth,
    throughDay: throughDay,
    seasonName: seasonName,
    thisSeason: thisSeason,
    patternSeasons: patternSeasons,
    patternLabels: patternLabels,
    definition: definition,
  };
}

function moneyRound(value: number) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function predictedSales(priorSales: number, seasons: number) {
  const n = seasons > 0 ? seasons : 1;
  return moneyRound((Number(priorSales) || 0) / n);
}

export function isPattern(seasons: number) {
  return seasons >= PATTERN_SEASONS;
}

export function isPredicted(row: PatternRow) {
  return isPattern(row.seasons) && !((Number(row.thisSales) || 0) > 0);
}

/** Latest invoice date among invoices with merchandise amount > 0. */
export function lastPositiveInvoiceDate(
  invoices: { date: unknown; amount: number }[]
): string | null {
  let latest: string | null = null;
  for (let i = 0; i < invoices.length; i++) {
    if (!((Number(invoices[i].amount) || 0) > 0)) continue;
    const text = dayText(invoices[i].date);
    if (!text) continue;
    if (!latest || text > latest) latest = text;
  }
  return latest;
}

function dayText(value: unknown) {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function emptySummary(): SeasonalSummary {
  return {
    customerPatterns: 0,
    customerPredicted: 0,
    customerPredictedDollars: 0,
    customerReturned: 0,
    productPatterns: 0,
    productPredicted: 0,
    productPredictedDollars: 0,
    productReturned: 0,
  };
}

function emptyResult(window: SeasonWindow, salesmanScoped = false): SeasonalNoShowResult {
  return {
    window: window,
    summary: emptySummary(),
    customers: [],
    products: [],
    salesmanScoped: salesmanScoped,
  };
}

/** One season's expected amount: average of the pattern seasons, not their sum. */
export function missedDollars(row: PatternRow) {
  if (!isPredicted(row)) return 0;
  return predictedSales(row.priorSales, row.seasons);
}

export function tallySeasonal(rows: PatternRow[]) {
  let patterns = 0;
  let predicted = 0;
  let predictedDollars = 0;
  let returned = 0;
  for (let i = 0; i < rows.length; i++) {
    if (!isPattern(rows[i].seasons)) continue;
    patterns += 1;
    if ((Number(rows[i].thisSales) || 0) > 0) {
      returned += 1;
      continue;
    }
    predicted += 1;
    predictedDollars += missedDollars(rows[i]);
  }
  return {
    patterns: patterns,
    predicted: predicted,
    predictedDollars: moneyRound(predictedDollars),
    returned: returned,
  };
}

export async function loadSeasonalNoShow(opts: {
  scope: TenantScope;
  year: number | null;
  month: number | null;
  salesman: string | null;
  branch: string | null;
  productLine: string | null;
  priceGroup: string | null;
  now?: Date;
}): Promise<SeasonalNoShowResult> {
  const window = seasonWindow(opts.year, opts.month, opts.now || new Date());
  const salesmanScoped =
    !!(opts.salesman && String(opts.salesman).trim()) || tenantScopeRestrictsSalesman(opts.scope);
  if (window.status === "not_started") return emptyResult(window, salesmanScoped);

  const scope = opts.scope;
  const sql = scopedSql(getSql() as any);
  const salesman = opts.salesman;
  const branch = opts.branch;
  const productLine = opts.productLine;
  const priceGroup = opts.priceGroup;
  const year0 = window.patternSeasons[0] ? window.patternSeasons[0].year : window.year - 1;
  const year1 = window.patternSeasons[1] ? window.patternSeasons[1].year : window.year - 2;
  const minSeasons = PATTERN_SEASONS;

  const [customerRows, productRows] = await Promise.all([
    sql`
      SELECT
        y.tenant_tag,
        y.cust,
        MAX(y.name) AS name,
        (ARRAY_AGG(y.salesman ORDER BY y.yr DESC) FILTER (WHERE y.yr < ${window.year} AND y.sales > 0))[1] AS salesman,
        (ARRAY_AGG(y.salesman_code ORDER BY y.yr DESC) FILTER (WHERE y.yr < ${window.year} AND y.sales > 0))[1] AS salesman_code,
        (ARRAY_AGG(y.branch ORDER BY y.yr DESC) FILTER (WHERE y.yr < ${window.year} AND y.sales > 0))[1] AS branch,
        COUNT(*) FILTER (WHERE y.yr < ${window.year} AND y.sales > 0)::int AS seasons,
        COALESCE(SUM(y.sales) FILTER (WHERE y.yr < ${window.year}), 0) AS prior_sales,
        COALESCE(SUM(y.sales) FILTER (WHERE y.yr = ${window.year}), 0) AS this_sales,
        MAX(y.last_d) FILTER (WHERE y.yr = ${window.year}) AS last_invoice
      FROM (
        SELECT
          x.tenant_tag,
          x.cust,
          MAX(x.name) AS name,
          EXTRACT(YEAR FROM x.d)::int AS yr,
          SUM(x.amt) AS sales,
          MAX(x.d) FILTER (WHERE x.amt > 0) AS last_d,
          (ARRAY_AGG(x.salesman ORDER BY x.amt DESC NULLS LAST))[1] AS salesman,
          (ARRAY_AGG(x.salesman_code ORDER BY x.amt DESC NULLS LAST))[1] AS salesman_code,
          (ARRAY_AGG(x.branch ORDER BY x.amt DESC NULLS LAST))[1] AS branch
        FROM (
          SELECT
            TRIM(h.tenant_id::text) AS tenant_tag,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), '') AS cust,
            COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') AS name,
            COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') AS salesman,
            COALESCE(NULLIF(TRIM(h.slsman), ''), '') AS salesman_code,
            COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') AS branch,
            h.inv_date::date AS d,
            COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) AS amt
          FROM public.nte_invoice_h h
          WHERE COALESCE(NULLIF(TRIM(h.cust_num), ''), '') <> ''
            AND h.inv_date IS NOT NULL
            AND EXTRACT(MONTH FROM h.inv_date::date) = ${window.month}
            AND EXTRACT(DAY FROM h.inv_date::date) <= ${window.throughDay}
            AND EXTRACT(YEAR FROM h.inv_date::date) IN (${window.year}::int, ${year0}::int, ${year1}::int)
            AND ${nteScopeFrag("h", scope)}
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
                AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
                AND ${nteTenantFrag("ddim", scope)}
                AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
        ) x
        GROUP BY x.tenant_tag, x.cust, EXTRACT(YEAR FROM x.d)
      ) y
      GROUP BY y.tenant_tag, y.cust
      HAVING COUNT(*) FILTER (WHERE y.yr < ${window.year} AND y.sales > 0) >= ${minSeasons}
    `,
    sql`
      SELECT
        y.tenant_tag,
        y.product,
        MAX(y.description) AS description,
        COUNT(*) FILTER (WHERE y.yr < ${window.year} AND y.sales > 0)::int AS seasons,
        COALESCE(SUM(y.sales) FILTER (WHERE y.yr < ${window.year}), 0) AS prior_sales,
        COALESCE(SUM(y.sales) FILTER (WHERE y.yr = ${window.year}), 0) AS this_sales
      FROM (
        SELECT
          x.tenant_tag,
          x.product,
          MAX(x.description) AS description,
          EXTRACT(YEAR FROM x.d)::int AS yr,
          SUM(x.amt) AS sales
        FROM (
          SELECT
            TRIM(d.tenant_id::text) AS tenant_tag,
            COALESCE(NULLIF(TRIM(d."PROD"), ''), '') AS product,
            COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '') AS description,
            h.inv_date::date AS d,
            COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0) AS amt
          FROM public.nte_invoice_d d
          INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
            AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text)
          WHERE COALESCE(NULLIF(TRIM(d."PROD"), ''), '') <> ''
            AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), '')) <> 'unknown'
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
            AND h.inv_date IS NOT NULL
            AND EXTRACT(MONTH FROM h.inv_date::date) = ${window.month}
            AND EXTRACT(DAY FROM h.inv_date::date) <= ${window.throughDay}
            AND EXTRACT(YEAR FROM h.inv_date::date) IN (${window.year}::int, ${year0}::int, ${year1}::int)
            AND ${nteTenantFrag("d", scope)}
            AND ${nteScopeFrag("h", scope)}
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ) x
        GROUP BY x.tenant_tag, x.product, EXTRACT(YEAR FROM x.d)
      ) y
      GROUP BY y.tenant_tag, y.product
      HAVING COUNT(*) FILTER (WHERE y.yr < ${window.year} AND y.sales > 0) >= ${minSeasons}
    `,
  ]);

  const customers: CustomerPattern[] = [];
  for (let i = 0; i < customerRows.length; i++) {
    const row = customerRows[i];
    const seasons = Number(row.seasons) || 0;
    const priorSales = Number(row.prior_sales) || 0;
    const thisSales = Number(row.this_sales) || 0;
    if (!isPredicted({ seasons: seasons, priorSales: priorSales, thisSales: thisSales })) continue;
    const tag = String(row.tenant_tag || "").trim();
    customers.push(
      attachTenantFields(scope, tag, {
        customer: String(row.cust || "").trim(),
        name: String(row.name || row.cust || "Unknown").trim(),
        salesman: String(row.salesman || "Unknown").trim() || "Unknown",
        salesmanCode: String(row.salesman_code || "").trim(),
        branch: String(row.branch || "Unknown").trim() || "Unknown",
        seasons: seasons,
        priorSales: moneyRound(priorSales),
        thisSales: moneyRound(thisSales),
        predictedSales: predictedSales(priorSales, seasons),
        lastInvoice: dayText(row.last_invoice),
      }) as CustomerPattern
    );
  }
  customers.sort(function (a, b) {
    return b.priorSales - a.priorSales;
  });

  const products: ProductPattern[] = [];
  for (let i = 0; i < productRows.length; i++) {
    const row = productRows[i];
    const seasons = Number(row.seasons) || 0;
    const priorSales = Number(row.prior_sales) || 0;
    const thisSales = Number(row.this_sales) || 0;
    if (!isPredicted({ seasons: seasons, priorSales: priorSales, thisSales: thisSales })) continue;
    const tag = String(row.tenant_tag || "").trim();
    products.push(
      attachTenantFields(scope, tag, {
        product: String(row.product || "").trim(),
        description: String(row.description || "").trim(),
        seasons: seasons,
        priorSales: moneyRound(priorSales),
        thisSales: moneyRound(thisSales),
        predictedSales: predictedSales(priorSales, seasons),
      }) as ProductPattern
    );
  }
  products.sort(function (a, b) {
    return b.priorSales - a.priorSales;
  });

  const customerAll = customerRows.map(function (row: any) {
    return {
      seasons: Number(row.seasons) || 0,
      priorSales: Number(row.prior_sales) || 0,
      thisSales: Number(row.this_sales) || 0,
    };
  });
  const productAll = productRows.map(function (row: any) {
    return {
      seasons: Number(row.seasons) || 0,
      priorSales: Number(row.prior_sales) || 0,
      thisSales: Number(row.this_sales) || 0,
    };
  });
  const customerTally = tallySeasonal(customerAll);
  const productTally = tallySeasonal(productAll);

  return {
    window: window,
    summary: {
      customerPatterns: customerTally.patterns,
      customerPredicted: customerTally.predicted,
      customerPredictedDollars: customerTally.predictedDollars,
      customerReturned: customerTally.returned,
      productPatterns: productTally.patterns,
      productPredicted: productTally.predicted,
      productPredictedDollars: productTally.predictedDollars,
      productReturned: productTally.returned,
    },
    customers: customers.slice(0, 100),
    products: products.slice(0, 100),
    salesmanScoped: salesmanScoped,
  };
}
