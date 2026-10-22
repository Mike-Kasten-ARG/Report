import { NextResponse } from "next/server";
import { getSql } from "../../lib/db";
import { parseInvoiceYearMonth, parseSlsmanCodesField } from "../../lib/invoiceSalesmanResolve";
import { yoyYearWindow, ytdLytdWindow } from "../../lib/years";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { demoJson, sessionDemoEnabled } from "../../lib/demo/session";
import { scaleMoney } from "../../lib/whatIf/apply";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";

export const dynamic = "force-dynamic";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MIN_PRIOR = 100000;

function num(value: unknown) {
  return Number(value) || 0;
}

function pctChange(current: number, previous: number) {
  if (previous <= 0) return null as number | null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function monthKey(year: number, month: number) {
  return year + "-" + String(month).padStart(2, "0");
}

function monthLabel(ym: string) {
  const parts = String(ym).split("-");
  const month = parseInt(parts[1] || "0", 10);
  const label = MONTH_LABELS[month - 1] || ym;
  return label + " " + parts[0];
}

function shortRange(startYm: string, endYm: string) {
  const a = String(startYm).split("-");
  const b = String(endYm).split("-");
  const start = (MONTH_LABELS[parseInt(a[1] || "0", 10) - 1] || startYm) + " " + a[0];
  if (startYm === endYm) return start;
  const end = (MONTH_LABELS[parseInt(b[1] || "0", 10) - 1] || endYm) + " " + b[0];
  return start + " – " + end;
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const demoMode = await sessionDemoEnabled();
    const { startDate, endDate, salesman, branch, year, month, productLine, priceGroup } = await parseInvoiceYearMonth(
      request,
      undefined,
      scoped.salesmanScope,
      { sql: sql, companyTag: companyTag, demoMode: demoMode }
    );
    const yoy = yoyYearWindow();
    const ytd = ytdLytdWindow(year, month);
    const compareYear = ytd.compareYear;
    const priorYear = ytd.priorYear;
    let histStart = priorYear + "-01-01";
    if (!year && yoy.startDate < histStart) histStart = yoy.startDate;
    const histEnd = ytd.ytdEnd;
    const ytdStart = ytd.ytdStart;
    const ytdEnd = ytd.ytdEnd;
    const lytdStart = ytd.lytdStart;
    const lytdEnd = ytd.lytdEnd;

    const [monthly, salesmanRows, customerRows, mixRows] = await Promise.all([
      sql`
        SELECT
          TO_CHAR(x.inv_date, 'YYYY-MM') as month,
          COALESCE(SUM(x.amt), 0) as revenue,
          COUNT(*) as invoices
        FROM (
          SELECT
            h.inv_date::date as inv_date,
            NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric as amt
          FROM public.nte_invoice_h h
          WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
            AND h.inv_date::date BETWEEN ${histStart}::date AND ${histEnd}::date
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
        ) x
        GROUP BY TO_CHAR(x.inv_date, 'YYYY-MM')
        ORDER BY month
      `,
      sql`
        SELECT
          x.salesman,
          STRING_AGG(DISTINCT x.slsman, ',' ORDER BY x.slsman) as slsman_codes,
          COALESCE(SUM(CASE WHEN x.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN x.amt ELSE 0 END), 0) as current_amt,
          COALESCE(SUM(CASE WHEN x.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN x.amt ELSE 0 END), 0) as previous_amt,
          COUNT(CASE WHEN x.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN 1 END) as current_count,
          COUNT(CASE WHEN x.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN 1 END) as previous_count
        FROM (
          SELECT
            COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
            NULLIF(TRIM(h.slsman), '') as slsman,
            h.inv_date::date as inv_date,
            NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric as amt
          FROM public.nte_invoice_h h
          WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
            AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
        ) x
        GROUP BY x.salesman
      `,
      sql`
        SELECT
          x.cust_num,
          MAX(x.cust_nm) as cust_nm,
          COALESCE(SUM(CASE WHEN x.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN x.amt ELSE 0 END), 0) as current_amt,
          COALESCE(SUM(CASE WHEN x.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN x.amt ELSE 0 END), 0) as previous_amt
        FROM (
          SELECT
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
            COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as cust_nm,
            h.inv_date::date as inv_date,
            NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric as amt
          FROM public.nte_invoice_h h
          WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
            AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
        ) x
        GROUP BY x.cust_num
        HAVING
          COALESCE(SUM(CASE WHEN x.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN x.amt ELSE 0 END), 0)
          + COALESCE(SUM(CASE WHEN x.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN x.amt ELSE 0 END), 0) >= 25000
      `,
      sql`
        SELECT
          TO_CHAR(x.inv_date, 'YYYY') as year,
          CASE
            WHEN COALESCE(x.amt, 0) < 500 THEN 'under500'
            WHEN COALESCE(x.amt, 0) < 2000 THEN 'from500'
            WHEN COALESCE(x.amt, 0) < 10000 THEN 'from2k'
            ELSE 'from10k'
          END as bucket,
          COALESCE(SUM(x.amt), 0) as revenue,
          COUNT(*) as invoices
        FROM (
          SELECT
            h.inv_date::date as inv_date,
            NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric as amt
          FROM public.nte_invoice_h h
          WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
            AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
        ) x
        GROUP BY TO_CHAR(x.inv_date, 'YYYY'),
          CASE
            WHEN COALESCE(x.amt, 0) < 500 THEN 'under500'
            WHEN COALESCE(x.amt, 0) < 2000 THEN 'from500'
            WHEN COALESCE(x.amt, 0) < 10000 THEN 'from2k'
            ELSE 'from10k'
          END
        ORDER BY year
      `,
    ]);

    const scales = await loadWhatIfScales(request);
    const byMonth: Record<string, { revenue: number; invoices: number }> = {};
    monthly.forEach((row: any) => {
      const key = String(row.month);
      let revenue = num(row.revenue);
      if (scales) {
        const year = parseInt(key.slice(0, 4), 10);
        const factor =
          year === compareYear
            ? scales.ytd.salesFactor
            : year === priorYear
              ? scales.lytd.salesFactor
              : scales.window.salesFactor;
        revenue = scaleMoney(revenue, factor);
      }
      byMonth[key] = { revenue: revenue, invoices: num(row.invoices) };
    });

    let lastCompareMonth = 0;
    for (let m = 1; m <= 12; m++) {
      if (byMonth[monthKey(compareYear, m)]) lastCompareMonth = m;
    }
    if (month && month <= lastCompareMonth) lastCompareMonth = month;
    if (!lastCompareMonth) {
      const endParts = String(ytdEnd).split("-");
      lastCompareMonth = parseInt(endParts[1] || "12", 10);
    }

    const yoyMonths: any[] = [];
    let currentRev = 0;
    let previousRev = 0;
    let currentInv = 0;
    let previousInv = 0;
    let wins = 0;
    let compared = 0;
    let hottest: any = null;
    let softest: any = null;
    let record: any = null;

    Object.keys(byMonth).forEach((key) => {
      const row = byMonth[key];
      if (!record || row.revenue > record.revenue) {
        record = { period: key, label: monthLabel(key), revenue: row.revenue, invoices: row.invoices };
      }
    });

    for (let m = 1; m <= lastCompareMonth; m++) {
      const currentPeriod = monthKey(compareYear, m);
      const previousPeriod = monthKey(priorYear, m);
      const cur = byMonth[currentPeriod] || { revenue: 0, invoices: 0 };
      const prev = byMonth[previousPeriod] || { revenue: 0, invoices: 0 };
      const delta = cur.revenue - prev.revenue;
      const pct = pctChange(cur.revenue, prev.revenue);
      const point = {
        month: MONTH_LABELS[m - 1],
        monthKey: String(m).padStart(2, "0"),
        period: currentPeriod,
        priorPeriod: previousPeriod,
        current: cur.revenue,
        previous: prev.revenue,
        currentInvoices: cur.invoices,
        previousInvoices: prev.invoices,
        delta,
        pct,
      };
      yoyMonths.push(point);
      currentRev += cur.revenue;
      previousRev += prev.revenue;
      currentInv += cur.invoices;
      previousInv += prev.invoices;
      if (prev.revenue >= MIN_PRIOR) {
        compared += 1;
        if (cur.revenue > prev.revenue) wins += 1;
        if (!hottest || delta > hottest.delta) hottest = point;
        if (!softest || delta < softest.delta) softest = point;
      }
    }

    const last3: string[] = [];
    for (let m = lastCompareMonth; m >= 1 && last3.length < 3; m--) {
      last3.unshift(monthKey(compareYear, m));
    }
    let paceCurrent = 0;
    let pacePrevious = 0;
    last3.forEach((key) => {
      paceCurrent += (byMonth[key] || { revenue: 0 }).revenue;
      const parts = key.split("-");
      const priorKey = priorYear + "-" + parts[1];
      pacePrevious += (byMonth[priorKey] || { revenue: 0 }).revenue;
    });

    const mapMover = (row: any, nameKey: string) => {
      let current = num(row.current_amt);
      let previous = num(row.previous_amt);
      if (scales) {
        current = scaleMoney(current, scales.ytd.salesFactor);
        previous = scaleMoney(previous, scales.lytd.salesFactor);
      }
      return {
        name: String(row[nameKey] || "Unknown"),
        current,
        previous,
        delta: current - previous,
        pct: pctChange(current, previous),
        count: num(row.current_count),
      };
    };

    const salesmanMovers = salesmanRows
      .map((row: any) => {
        const mover = mapMover(row, "salesman");
        return {
          ...mover,
          salesman: String(row.salesman || mover.name || "Unknown"),
          slsmanCodes: parseSlsmanCodesField(row.slsman_codes),
        };
      })
      .filter((row: any) => Math.abs(row.delta) >= 1000)
      .sort((a: any, b: any) => b.delta - a.delta);
    const heating = salesmanMovers.filter((row: any) => row.delta > 0).slice(0, 6);
    const cooling = salesmanMovers.filter((row: any) => row.delta < 0).slice(-6).reverse();

    const customerMovers = customerRows
      .map((row: any) => {
        let current = num(row.current_amt);
        let previous = num(row.previous_amt);
        if (scales) {
          current = scaleMoney(current, scales.ytd.salesFactor);
          previous = scaleMoney(previous, scales.lytd.salesFactor);
        }
        return {
          cust: String(row.cust_num || "Unknown"),
          name: String(row.cust_nm || row.cust_num || "Unknown"),
          current: current,
          previous: previous,
          delta: current - previous,
          pct: pctChange(current, previous),
        };
      })
      .sort((a: any, b: any) => Math.abs(b.delta) - Math.abs(a.delta));
    const customerSwings = customerMovers.slice(0, 10).sort((a: any, b: any) => b.delta - a.delta);

    const mixYears: string[] = [];
    const mixMap: Record<string, any> = {};
    mixRows.forEach((row: any) => {
      const y = String(row.year);
      if (mixYears.indexOf(y) === -1) mixYears.push(y);
      if (!mixMap[y]) mixMap[y] = { year: y, under500: 0, from500: 0, from2k: 0, from10k: 0 };
      const bucket = String(row.bucket);
      if (bucket === "under500" || bucket === "from500" || bucket === "from2k" || bucket === "from10k") {
        let amount = num(row.revenue);
        if (scales) {
          const yearNum = parseInt(y, 10);
          const factor =
            yearNum === compareYear
              ? scales.ytd.salesFactor
              : yearNum === priorYear
                ? scales.lytd.salesFactor
                : scales.window.salesFactor;
          amount = scaleMoney(amount, factor);
        }
        mixMap[y][bucket] = amount;
      }
    });
    mixYears.sort();
    const sizeMix = mixYears.map((y) => {
      const row = mixMap[y];
      const total = row.under500 + row.from500 + row.from2k + row.from10k;
      const share = (n: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);
      return {
        year: y,
        total,
        under500: row.under500,
        from500: row.from500,
        from2k: row.from2k,
        from10k: row.from10k,
        under500Pct: share(row.under500),
        from500Pct: share(row.from500),
        from2kPct: share(row.from2k),
        from10kPct: share(row.from10k),
      };
    });

    const ticketCurrent = currentInv > 0 ? currentRev / currentInv : 0;
    const ticketPrevious = previousInv > 0 ? previousRev / previousInv : 0;

    return demoJson({
      compareYear,
      priorYear,
      vsLabel: ytd.vsLabel,
      beatLastYear: { wins, months: compared },
      headlines: {
        hottest: hottest
          ? {
              period: hottest.period,
              label: monthLabel(hottest.period),
              revenue: hottest.current,
              delta: hottest.delta,
              pct: hottest.pct,
            }
          : null,
        softest: softest && (!hottest || softest.period !== hottest.period)
          ? {
              period: softest.period,
              label: monthLabel(softest.period),
              revenue: softest.current,
              delta: softest.delta,
              pct: softest.pct,
            }
          : null,
        pace: last3.length
          ? {
              current: paceCurrent,
              previous: pacePrevious,
              pct: pctChange(paceCurrent, pacePrevious),
              label: shortRange(last3[0], last3[last3.length - 1]),
            }
          : null,
        ticket: {
          current: ticketCurrent,
          previous: ticketPrevious,
          pct: pctChange(ticketCurrent, ticketPrevious),
        },
        record,
      },
      yoyMonths,
      heating,
      cooling,
      customerSwings,
      sizeMix,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
