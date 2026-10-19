/**
 * Combined GL loads membership tags in one W3 query (IS-row dedupe +
 * #403 report ranking) and stamps the #397 calendar alignment banner.
 */
import { loadGlPeriods } from "./glLib";
import type { GlLoadScope } from "./glScope";
import { resolveStatementPeriod, type ResolvedStatementPeriod } from "./glStatement/periodAdapter";

export const GL_COMBINED_ALIGNMENT_BANNER =
  "Combined GL is aligned to calendar period-end dates. Tenants may close on different fiscal calendars.";

export async function loadGlPeriodsForScope(
  year: number | null,
  yearSpan: number,
  scope: GlLoadScope
) {
  const loaded = await loadGlPeriods(year, yearSpan, scope);
  return Object.assign({}, loaded, {
    alignmentBanner: scope.mode === "combined" ? GL_COMBINED_ALIGNMENT_BANNER : null,
  });
}

export async function resolveStatementPeriodForScope(
  request: Request,
  scope: GlLoadScope
): Promise<ResolvedStatementPeriod & { alignmentBanner: string | null }> {
  const resolved = await resolveStatementPeriod(request, scope);
  return Object.assign({}, resolved, {
    alignmentBanner: scope.mode === "combined" ? GL_COMBINED_ALIGNMENT_BANNER : null,
  });
}
