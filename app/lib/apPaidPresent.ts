/**
 * AP Payments presentation. The paid KPI is average check-minus-invoice
 * days, not GL Days Sales Outstanding. Stacked on-time shares must not
 * leak IEEE leftovers onto the percent axis.
 */

export const AP_DAYS_TO_PAY_LABEL = "Average days to pay";

export type OnTimeShareCounts = {
  late: number;
  onTime: number;
  total: number;
};

export type OnTimeShares = {
  late: number;
  onTime: number;
};

/** Main-branch math: (part / total) * 100 per series, then add. */
export function naiveStackedShares(counts: OnTimeShareCounts): OnTimeShares {
  const total = Number(counts.total) || 0;
  if (!total) return { late: 0, onTime: 0 };
  return {
    late: (Number(counts.late) / total) * 100,
    onTime: (Number(counts.onTime) / total) * 100,
  };
}

/**
 * Round on-time to one decimal and give late the remainder so a two-series
 * stack is exactly 100 (or 0 when the month is empty).
 */
export function stackedOnTimeShares(counts: OnTimeShareCounts): OnTimeShares {
  const total = Number(counts.total) || 0;
  if (!total) return { late: 0, onTime: 0 };
  const onTime = Number(((Number(counts.onTime) / total) * 100).toFixed(1));
  const late = Number((100 - onTime).toFixed(1));
  return { late: late, onTime: onTime };
}

export function paidOnTimeTimeline(
  monthMap: Record<string, OnTimeShareCounts>
): Array<{ month: string; late: number; onTime: number }> {
  return Object.keys(monthMap)
    .sort()
    .map(function (month) {
      const shares = stackedOnTimeShares(monthMap[month]);
      return { month: month, late: shares.late, onTime: shares.onTime };
    });
}

export function formatPercentAxisTick(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0%";
  return n.toFixed(0) + "%";
}
