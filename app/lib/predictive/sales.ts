import { getSql } from "../db";
import { dashHref } from "../dashHref";
import { ytdLytdWindow } from "../years";
import { makePrediction } from "./format";
import {
  CHURN_CANDIDATE_LIMIT,
  churnHighlightCopy,
  rankChurnAccounts,
  tenantContextFromRows,
  type ChurnAccountInput,
} from "./churn";
import {
  buyGapThreshold,
  dateLabel,
  isBuyGap,
  limitPredictions,
  moneyLabel,
  typicalGapDays,
} from "./rules";
import type { Prediction, PredictContext } from "./types";
import type { TenantScope } from "../tenant-scope";
import { combinedTenantParams, isCombinedScope, masterKey, tenantTagOf, tenantTagsFrom, withTenantField } from "../tenantScopeQuery";

function href(ctx: PredictContext, path: string, extra?: Record<string, string>) {
  return dashHref(
    path,
    { year: ctx.year, month: ctx.month, salesman: ctx.salesman, branch: ctx.branch, productLine: ctx.productLine, priceGroup: ctx.priceGroup },
    extra
  );
}

function yearMonth(ctx: PredictContext) {
  const yearRaw = ctx.year && ctx.year !== "all" ? parseInt(ctx.year, 10) : NaN;
  const monthRaw = ctx.month && ctx.month !== "all" ? parseInt(ctx.month, 10) : NaN;
  return {
    year: Number.isInteger(yearRaw) ? yearRaw : null,
    month: Number.isInteger(monthRaw) ? monthRaw : null,
    salesman: ctx.salesman && ctx.salesman !== "all" ? ctx.salesman : null,
    branch: ctx.branch && ctx.branch !== "all" ? ctx.branch : null,
    productLine: ctx.productLine && ctx.productLine !== "all" ? ctx.productLine : null,
    priceGroup: ctx.priceGroup && ctx.priceGroup !== "all" ? ctx.priceGroup : null,
  };
}

export async function predictChurn(ctx: PredictContext): Promise<Prediction[]> {
  const sql = getSql();
  const ym = yearMonth(ctx);
  const w = ytdLytdWindow(ym.year, ym.month);
  const tags = tenantTagsFrom(ctx);
  const salesman = ym.salesman;
  const branch = ym.branch;
  const productLine = ym.productLine;
  const priceGroup = ym.priceGroup;
  const rows = await sql`
    SELECT
      x.tenant_tag,
      x.cust,
      x.name,
      x.last_invoice,
      GREATEST(0, CURRENT_DATE - x.last_invoice) as days_since,
      x.last90,
      x.prior90,
      x.ytd,
      x.lytd,
      SUM(x.lytd) OVER () as tenant_lytd,
      SUM(x.prior90) OVER () as tenant_prior90
    FROM (
      SELECT
        TRIM(h.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
        MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
        MAX(h.inv_date::date) as last_invoice,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= (CURRENT_DATE - 90) THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as last90,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= (CURRENT_DATE - 180) AND h.inv_date::date < (CURRENT_DATE - 90) THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as prior90,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as ytd,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as lytd
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= (${w.lytdStart}::date - 30)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY 1, 2
    ) x
    WHERE x.prior90 > 0 OR x.lytd > 0 OR x.last90 > 0
    ORDER BY GREATEST(x.prior90, x.lytd) DESC, GREATEST(0, CURRENT_DATE - x.last_invoice) DESC
    LIMIT ${CHURN_CANDIDATE_LIMIT}
  `;

  const accounts: ChurnAccountInput[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    accounts.push({
      cust: String(row.cust || "").trim(),
      name: String(row.name || row.cust || "Customer").trim(),
      lastInvoice: row.last_invoice,
      daysSinceLast: Number(row.days_since) || 0,
      prior90Sales: Number(row.prior90) || 0,
      last90Sales: Number(row.last90) || 0,
      ytd: Number(row.ytd) || 0,
      lytd: Number(row.lytd) || 0,
    });
  }
  const ranked = rankChurnAccounts(accounts, tenantContextFromRows(rows));
  const out: Prediction[] = [];
  for (let i = 0; i < ranked.length; i++) {
    const classified = ranked[i];
    const row = classified.input;
    const daysSince = Number(row.daysSinceLast) || 0;
    const name = String(row.name || row.cust || "Customer").trim();
    const cust = String(row.cust || "").trim();
    const copy = churnHighlightCopy(classified, name);
    out.push(
      makePrediction({
        type: "churn",
        typeLabel: copy.typeLabel,
        subjectKey: isCombinedScope(ctx) ? masterKey(tenantTagOf(row), cust || name) : cust || name,
        title: copy.title,
        forecast: copy.forecast,
        confidencePct: classified.score,
        drivers: [
          "Last invoice " + dateLabel(row.lastInvoice) + " · " + String(daysSince) + " days ago",
          "Last 90 days " + moneyLabel(Number(row.last90Sales) || 0) + " vs prior 90 " + moneyLabel(Number(row.prior90Sales) || 0),
          "YTD " + moneyLabel(Number(row.ytd) || 0) + " vs LYTD " + moneyLabel(Number(row.lytd) || 0),
          classified.bucket === "emerging"
            ? "Emerging exposure " + moneyLabel(classified.exposure)
            : "Win-back baseline " + moneyLabel(classified.baseline),
        ],
        action: copy.action,
        href: href(ctx, "/mikes-360/customer", Object.assign({ customer: cust }, combinedTenantParams(ctx, row))),
        subject: withTenantField({ kind: "customer", key: cust, name: name }, tenantTagOf(row), isCombinedScope(ctx)),
        tenant: isCombinedScope(ctx) ? tenantTagOf(row) : undefined,
        minSample: { required: 1, actual: Number(row.prior90Sales) > 0 || Number(row.lytd) > 0 ? 1 : 0, unit: "prior-activity windows" },
        metrics: {
          daysSinceLast: daysSince,
          last90: Number(row.last90Sales) || 0,
          prior90: Number(row.prior90Sales) || 0,
          ytd: Number(row.ytd) || 0,
          lytd: Number(row.lytd) || 0,
          exposure: classified.exposure,
          baseline: classified.baseline,
          materiality: classified.materiality,
          bucket: classified.bucket,
        },
      })
    );
  }
  return out;
}

export async function predictBuyGaps(ctx: PredictContext): Promise<Prediction[]> {
  const sql = getSql();
  const ym = yearMonth(ctx);
  const tags = tenantTagsFrom(ctx);
  const salesman = ym.salesman;
  const branch = ym.branch;
  const productLine = ym.productLine;
  const priceGroup = ym.priceGroup;
  const rows = await sql`
    SELECT
      l.cust,
      l.name,
      l.product_line,
      l.first_buy,
      l.last_buy,
      l.invoices,
      l.line_sales,
      GREATEST(0, CURRENT_DATE - l.last_buy) as days_since_line,
      GREATEST(0, CURRENT_DATE - r.last_any) as days_since_any
    FROM (
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
        TRIM(h.tenant_id::text) as tenant_tag,
        MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
        COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as product_line,
        MIN(h.inv_date::date) as first_buy,
        MAX(h.inv_date::date) as last_buy,
        COUNT(*)::int as invoices,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as line_sales
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= (CURRENT_DATE - 365)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
        AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
      GROUP BY 1, 2, 4
    ) l
    INNER JOIN (
      SELECT
        COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
        TRIM(h.tenant_id::text) as tenant_tag,
        MAX(h.inv_date::date) as last_any
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= (CURRENT_DATE - 45)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY 1, 2
    ) r ON r.cust = l.cust AND r.tenant_tag = l.tenant_tag
    WHERE l.invoices >= 3
      AND l.line_sales > 0
      AND l.product_line <> 'Unknown'
    ORDER BY l.line_sales DESC
    LIMIT 80
  `;

  const out: Prediction[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const invoices = Number(row.invoices) || 0;
    const typical = typicalGapDays(String(row.first_buy || ""), String(row.last_buy || ""), invoices);
    const daysSinceLine = Number(row.days_since_line) || 0;
    const daysSinceAny = Number(row.days_since_any) || 0;
    const lineSales = Number(row.line_sales) || 0;
    if (
      !isBuyGap({
        invoices: invoices,
        daysSinceLine: daysSinceLine,
        typicalGapDays: typical,
        daysSinceAny: daysSinceAny,
        lineSales: lineSales,
      })
    ) {
      continue;
    }
    const threshold = buyGapThreshold(typical);
    const name = String(row.name || row.cust || "Customer").trim();
    const line = String(row.product_line || "").trim();
    const cust = String(row.cust || "").trim();
    let score = 58;
    if (daysSinceLine >= threshold * 1.5) score += 12;
    if (lineSales >= 5000) score += 10;
    if (invoices >= 6) score += 8;

    out.push(
      makePrediction({
        type: "buy_gap",
        typeLabel: "Buy-gap (stopped buying a line)",
        subjectKey: (isCombinedScope(ctx) ? masterKey(tenantTagOf(row), cust) : cust) + "|" + line,
        title: "Forecast buy-gap · " + name + " / " + line,
        forecast:
          name +
          " looks to have stopped buying " +
          line +
          " if their usual cadence holds — they are still buying other lines.",
        confidencePct: score,
        drivers: [
          "Last " + line + " buy " + dateLabel(row.last_buy) + " · " + String(daysSinceLine) + " days ago",
          "Typical gap ~" + String(Math.round(typical || 0)) + " days · flag after " + String(Math.round(threshold)) + " days",
          String(invoices) + " invoices on the line in 12 months · " + moneyLabel(lineSales),
          "Still invoicing elsewhere (last any invoice " + String(daysSinceAny) + " days ago)",
        ],
        action: "Open Invoice Detail for this account and offer the missing line.",
        href: href(ctx, "/invoice-dash/detail", Object.assign({ customer: cust }, combinedTenantParams(ctx, row))),
        subject: { kind: "customer-line", key: cust + "|" + line, name: name + " · " + line },
        tenant: isCombinedScope(ctx) ? tenantTagOf(row) : undefined,
        metrics: {
          daysSinceLine: daysSinceLine,
          typicalGapDays: Math.round(typical),
          invoices: invoices,
          lineSales: lineSales,
          daysSinceAny: daysSinceAny,
        },
      })
    );
  }
  return limitPredictions(out);
}

export async function predictMarginErosion(ctx: PredictContext): Promise<Prediction[]> {
  const sql = getSql();
  const ym = yearMonth(ctx);
  const w = ytdLytdWindow(ym.year, ym.month);
  const tags = tenantTagsFrom(ctx);
  const salesman = ym.salesman;
  const branch = ym.branch;
  const productLine = ym.productLine;
  const priceGroup = ym.priceGroup;
  const [customers, products] = await Promise.all([
    sql`
        SELECT
        x.tenant_tag,
        x.cust,
        x.name,
        x.sales,
        x.gp,
        x.gp_ly,
        (x.gp - x.gp_ly) as drop
      FROM (
        SELECT
          TRIM(h.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
          MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as sales,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as gp,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as gp_ly
        FROM public.nte_invoice_h h
        WHERE 1=1
          AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
          AND h.inv_date IS NOT NULL
          AND h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.ytdEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
            SELECT 1 FROM public.nte_invoice_d ddim
            WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
              AND TRIM(ddim.tenant_id::text) = ANY(${tags}::text[])
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
          ))
        GROUP BY 1, 2
      ) x
      WHERE (x.gp - x.gp_ly) < 0 AND x.sales > 0
      ORDER BY (x.gp - x.gp_ly) ASC
      LIMIT 8
    `,
    sql`
        SELECT
        x.tenant_tag,
        x.product,
        x.description,
        x.sales,
        x.gp,
        x.gp_ly,
        (x.gp - x.gp_ly) as drop
      FROM (
        SELECT
          TRIM(d.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
          MAX(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '')) as description,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as sales,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN COALESCE(
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            0
          ) ELSE 0 END), 0) as gp,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN COALESCE(
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            NULLIF(REGEXP_REPLACE(TRIM(d."LINE.GP$"), '[,[:space:]]', '', 'g'), '')::numeric,
            0
          ) ELSE 0 END), 0) as gp_ly
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
          AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text)
          AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
          AND h.inv_date IS NOT NULL
          AND h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.ytdEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        GROUP BY 1, 2
      ) x
      WHERE (x.gp - x.gp_ly) < 0 AND x.sales > 0
      ORDER BY (x.gp - x.gp_ly) ASC
      LIMIT 8
    `,
  ]);

  const out: Prediction[] = [];
  for (let i = 0; i < customers.length; i++) {
    const row = customers[i];
    const drop = Number(row.drop) || 0;
    const sales = Number(row.sales) || 0;
    if (!(drop < 0) || !(sales > 0)) continue;
    const name = String(row.name || row.cust || "Customer").trim();
    const cust = String(row.cust || "").trim();
    let score = 56;
    if (Math.abs(drop) >= 2000) score += 12;
    if (Math.abs(drop) >= 8000) score += 10;
    if (sales >= 10000) score += 8;
    out.push(
      makePrediction({
        type: "margin_erosion",
        typeLabel: "Margin-erosion accounts & SKUs",
        subjectKey: "cust:" + (isCombinedScope(ctx) ? masterKey(tenantTagOf(row), cust) : cust),
        title: "Forecast margin erosion · " + name,
        forecast:
          name +
          " is on track to keep giving back GP$ versus last year if the YTD drop continues.",
        confidencePct: score,
        drivers: [
          "YTD GP$ " + moneyLabel(Number(row.gp) || 0) + " vs LYTD " + moneyLabel(Number(row.gp_ly) || 0),
          "GP$ change " + moneyLabel(drop),
          "YTD sales " + moneyLabel(sales),
        ],
        action: "Open the Margin Report and price-review this account.",
        href: href(ctx, "/invoice-dash/margin", Object.assign({ customer: cust }, combinedTenantParams(ctx, row))),
        subject: { kind: "customer", key: cust, name: name },
        tenant: isCombinedScope(ctx) ? tenantTagOf(row) : undefined,
        metrics: { sales: sales, gp: Number(row.gp) || 0, gpLy: Number(row.gp_ly) || 0, drop: drop },
      })
    );
  }
  for (let i = 0; i < products.length; i++) {
    const row = products[i];
    const drop = Number(row.drop) || 0;
    const sales = Number(row.sales) || 0;
    if (!(drop < 0) || !(sales > 0)) continue;
    const prod = String(row.product || "").trim() || "SKU";
    let score = 54;
    if (Math.abs(drop) >= 1500) score += 12;
    if (Math.abs(drop) >= 6000) score += 10;
    out.push(
      makePrediction({
        type: "margin_erosion",
        typeLabel: "Margin-erosion accounts & SKUs",
        subjectKey: "sku:" + (isCombinedScope(ctx) ? masterKey(tenantTagOf(row), prod) : prod),
        title: "Forecast margin erosion · " + prod,
        forecast:
          prod +
          " is forecast to keep eroding GP$ versus last year if current invoice margins hold.",
        confidencePct: score,
        drivers: [
          "YTD line GP$ " + moneyLabel(Number(row.gp) || 0) + " vs LYTD " + moneyLabel(Number(row.gp_ly) || 0),
          "GP$ change " + moneyLabel(drop),
          String(row.description || prod),
        ],
        action: "Open the Margin Report and check cost / price on this SKU.",
        href: href(ctx, "/invoice-dash/margin", Object.assign({ product: prod }, combinedTenantParams(ctx, row))),
        subject: { kind: "sku", key: prod, name: prod },
        tenant: isCombinedScope(ctx) ? tenantTagOf(row) : undefined,
        metrics: { sales: sales, gp: Number(row.gp) || 0, gpLy: Number(row.gp_ly) || 0, drop: drop },
      })
    );
  }
  return limitPredictions(out);
}
