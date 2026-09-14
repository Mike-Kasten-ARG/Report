export const YOY_PRIOR_YEARS = 2;

export function yoyYearWindow(now = new Date()) {
  const currentYear = now.getFullYear();
  const startYear = currentYear - YOY_PRIOR_YEARS;
  const years: number[] = [];
  for (let year = startYear; year <= currentYear; year++) {
    years.push(year);
  }
  return {
    currentYear,
    startYear,
    years,
    startDate: `${startYear}-01-01`,
    endDate: `${currentYear}-12-31`,
  };
}

export function sidebarYears(now = new Date()) {
  return yoyYearWindow(now).years.slice().reverse();
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function asOfParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const num = (type: string) => {
    const part = parts.filter((p) => p.type === type)[0];
    return parseInt(part ? part.value : "0", 10);
  };
  return { year: num("year"), month: num("month"), day: num("day") };
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoDay(year: number, month: number, day: number) {
  const max = lastDayOfMonth(year, month);
  return `${year}-${pad2(month)}-${pad2(day > max ? max : day)}`;
}

/** YTD vs the same calendar span last year (LYTD). Incomplete years/months stop at as-of date. */
export function ytdLytdWindow(
  year: number | null,
  month: number | null,
  now = new Date()
) {
  const asOf = asOfParts(now);
  const compareYear = year || asOf.year;
  const priorYear = compareYear - 1;

  if (month) {
    const monthComplete =
      compareYear < asOf.year || (compareYear === asOf.year && month < asOf.month);
    const throughDay = monthComplete
      ? lastDayOfMonth(compareYear, month)
      : compareYear === asOf.year && month === asOf.month
        ? asOf.day
        : lastDayOfMonth(compareYear, month);
    return {
      ytdStart: isoDay(compareYear, month, 1),
      ytdEnd: isoDay(compareYear, month, throughDay),
      lytdStart: isoDay(priorYear, month, 1),
      lytdEnd: isoDay(priorYear, month, throughDay),
      compareYear,
      priorYear,
      vsLabel: "LMTD",
    };
  }

  const yearComplete = compareYear < asOf.year;
  const ytdEnd = yearComplete
    ? isoDay(compareYear, 12, 31)
    : compareYear === asOf.year
      ? isoDay(compareYear, asOf.month, asOf.day)
      : isoDay(compareYear, 12, 31);

  const endParts = ytdEnd.split("-");
  const endMonth = parseInt(endParts[1], 10);
  const endDay = parseInt(endParts[2], 10);
  return {
    ytdStart: isoDay(compareYear, 1, 1),
    ytdEnd,
    lytdStart: isoDay(priorYear, 1, 1),
    lytdEnd: isoDay(priorYear, endMonth, endDay),
    compareYear,
    priorYear,
    vsLabel: "LYTD",
  };
}
