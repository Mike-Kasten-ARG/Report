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
