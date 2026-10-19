/**
 * Combined GL loads each membership tenant's ledger and aligns on calendar
 * period-end dates (tenants may use different fiscal calendars).
 */
import { loadGlPeriods, type GlPeriod } from "./glLib";
import { resolveStatementPeriod, type ResolvedStatementPeriod } from "./glStatement/periodAdapter";

export const GL_COMBINED_ALIGNMENT_BANNER =
  "Combined GL is aligned to calendar period-end dates. Tenants may close on different fiscal calendars.";

export type GlTenantScopeRef = {
  mode: string;
  tenantTags: string[];
  primary: { tag: string };
};

function scopeTags(scope: GlTenantScopeRef): string[] {
  const raw = scope.tenantTags && scope.tenantTags.length ? scope.tenantTags : [scope.primary && scope.primary.tag];
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const tag = String(raw[i] || "").trim();
    if (tag && out.indexOf(tag) < 0) out.push(tag);
  }
  return out;
}

function mergePeriodLists(parts: Array<{ periods: GlPeriod[]; pair: { latest: number; prior: number }; available: number[] }>) {
  const periods: GlPeriod[] = [];
  const available: number[] = [];
  let latest = 0;
  let prior = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    for (let j = 0; j < part.periods.length; j++) periods.push(part.periods[j]);
    for (let a = 0; a < part.available.length; a++) {
      if (available.indexOf(part.available[a]) < 0) available.push(part.available[a]);
    }
    if (part.pair.latest > latest) latest = part.pair.latest;
    if (part.pair.prior > prior) prior = part.pair.prior;
  }
  periods.sort(function (a, b) {
    if (a.endDate < b.endDate) return -1;
    if (a.endDate > b.endDate) return 1;
    return a.groupCode.localeCompare(b.groupCode);
  });
  return {
    periods: periods,
    pair: { latest: latest, prior: prior || (latest ? latest - 1 : 0) },
    available: available,
  };
}

export async function loadGlPeriodsForScope(
  year: number | null,
  yearSpan: number,
  scope: GlTenantScopeRef
) {
  const tags = scopeTags(scope);
  const parts: Array<{ periods: GlPeriod[]; pair: { latest: number; prior: number }; available: number[] }> = [];
  for (let i = 0; i < tags.length; i++) {
    parts.push(await loadGlPeriods(year, yearSpan, tags[i]));
  }
  const merged = mergePeriodLists(parts);
  return Object.assign({}, merged, {
    alignmentBanner: tags.length > 1 ? GL_COMBINED_ALIGNMENT_BANNER : null,
  });
}

export async function resolveStatementPeriodForScope(
  request: Request,
  scope: GlTenantScopeRef
): Promise<ResolvedStatementPeriod & { alignmentBanner: string | null }> {
  const tags = scopeTags(scope);
  if (!tags.length) {
    const empty = await resolveStatementPeriod(request, scope.primary && scope.primary.tag ? scope.primary.tag : null);
    return Object.assign({}, empty, { alignmentBanner: null });
  }
  if (tags.length === 1) {
    const single = await resolveStatementPeriod(request, tags[0]);
    return Object.assign({}, single, { alignmentBanner: null });
  }
  const parts: ResolvedStatementPeriod[] = [];
  for (let i = 0; i < tags.length; i++) {
    parts.push(await resolveStatementPeriod(request, tags[i]));
  }
  const periods: GlPeriod[] = [];
  const catalog = parts[0] ? parts[0].catalog.slice() : [];
  for (let i = 0; i < parts.length; i++) {
    for (let j = 0; j < parts[i].periods.length; j++) periods.push(parts[i].periods[j]);
  }
  const base = parts[0] || (await resolveStatementPeriod(request, tags[0]));
  return Object.assign({}, base, {
    periods: periods,
    catalog: catalog,
    alignmentBanner: GL_COMBINED_ALIGNMENT_BANNER,
  });
}
