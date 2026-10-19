const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type TrendMonthRevenue = {
  period: string;
  label: string;
  revenue: number;
  invoices: number;
};

export type YoYChartMonth = {
  period?: string;
  priorPeriod?: string;
  current?: number;
  previous?: number;
  currentInvoices?: number;
  previousInvoices?: number;
};

export function trendMonthLabel(ym: string) {
  const parts = String(ym || "").split("-");
  const month = parseInt(parts[1] || "0", 10);
  const label = MONTH_LABELS[month - 1] || ym;
  return label + " " + (parts[0] || "");
}

function yearOfPeriod(period: string) {
  return String(period || "").slice(0, 4);
}

function considerPeak(
  record: TrendMonthRevenue | null,
  period: string | undefined,
  revenue: number,
  invoices: number
): TrendMonthRevenue | null {
  const key = String(period || "").trim();
  if (!key) return record;
  if (!record || revenue > record.revenue) {
    return { period: key, label: trendMonthLabel(key), revenue: revenue, invoices: invoices };
  }
  return record;
}

/** Peak month among YYYY-MM keys that belong to the years drawn on the YoY chart. */
export function peakMonthForYears(
  byMonth: Record<string, { revenue?: number; invoices?: number }>,
  years: Array<number | string>
): TrendMonthRevenue | null {
  const allowed: Record<string, true> = {};
  for (let i = 0; i < years.length; i++) {
    const year = String(years[i] || "").trim();
    if (year) allowed[year] = true;
  }
  let record: TrendMonthRevenue | null = null;
  const keys = Object.keys(byMonth);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!allowed[yearOfPeriod(key)]) continue;
    const row = byMonth[key] || {};
    record = considerPeak(record, key, Number(row.revenue) || 0, Number(row.invoices) || 0);
  }
  return record;
}

/**
 * Peak among the bars actually drawn: this-year and last-year values for
 * each month on the This Year vs Last Year chart.
 */
export function peakMonthInChart(yoyMonths: YoYChartMonth[]): TrendMonthRevenue | null {
  let record: TrendMonthRevenue | null = null;
  for (let i = 0; i < yoyMonths.length; i++) {
    const row = yoyMonths[i] || {};
    record = considerPeak(record, row.period, Number(row.current) || 0, Number(row.currentInvoices) || 0);
    record = considerPeak(record, row.priorPeriod, Number(row.previous) || 0, Number(row.previousInvoices) || 0);
  }
  return record;
}
