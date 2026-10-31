/** One percent from the two spans on the screen. */
export function growthPctFromSpans(ytd: unknown, lytd: unknown): number | null {
  const current = Number(ytd);
  const prior = Number(lytd);
  if (!Number.isFinite(current) || !Number.isFinite(prior) || !(prior > 0)) return null;
  return Math.round(((current - prior) / prior) * 1000) / 10;
}
