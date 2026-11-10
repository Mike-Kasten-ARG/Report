/**
 * Peak month for Invoice Trends "This Year vs Last Year".
 * The annotation says "Peak month in view", so it must use the same months
 * the YoY chart plots (compareYear and priorYear through lastCompareMonth),
 * not the wider histStart window that can include earlier years.
 */

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type TrendsYoyMonth = {
  period: string;
  priorPeriod: string;
  current: number;
  previous: number;
  currentInvoices?: number;
  previousInvoices?: number;
};

export type TrendsPeakMonth = {
  period: string;
  label: string;
  revenue: number;
  invoices: number;
};

function monthLabel(ym: string) {
  const parts = String(ym).split("-");
  const month = parseInt(parts[1] || "0", 10);
  const label = MONTH_LABELS[month - 1] || ym;
  return label + " " + parts[0];
}

function candidate(period: string, revenue: number, invoices: number): TrendsPeakMonth {
  return {
    period: period,
    label: monthLabel(period),
    revenue: Number(revenue) || 0,
    invoices: Number(invoices) || 0,
  };
}

export function peakMonthInYoyView(yoyMonths: TrendsYoyMonth[] | null | undefined): TrendsPeakMonth | null {
  const rows = Array.isArray(yoyMonths) ? yoyMonths : [];
  let record: TrendsPeakMonth | null = null;
  for (let i = 0; i < rows.length; i++) {
    const point = rows[i];
    const pair = [
      candidate(point.priorPeriod, point.previous, point.previousInvoices || 0),
      candidate(point.period, point.current, point.currentInvoices || 0),
    ];
    for (let j = 0; j < pair.length; j++) {
      const row = pair[j];
      if (!(row.revenue > 0)) continue;
      if (!record || row.revenue > record.revenue) record = row;
    }
  }
  return record;
}
