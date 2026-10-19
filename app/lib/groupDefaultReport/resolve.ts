import type { TabAccess } from "../nav/tabs";
import {
  resolveGroupDefault,
  type GroupDefaultDecision,
  type GroupDefaultPref,
} from "./catalog";
import {
  clearGroupDefaultReportSafe,
  getGroupDefaultReportSafe,
  listGroupDefaultReportsSafe,
} from "./store";

export type GroupDefaultSession = {
  tenantId: string;
  userId: string;
  isMaster?: boolean;
  allowedTabs?: string[] | null;
  hasGlAccess?: boolean;
};

export type ResolvedGroupDefault = {
  groupKey: string;
  reportKey: string | null;
  href: string;
};

function accessOf(session: GroupDefaultSession): TabAccess {
  return {
    isMaster: !!session.isMaster,
    allowedTabs: Array.isArray(session.allowedTabs) ? session.allowedTabs : null,
    hasGlAccess: session.hasGlAccess !== false,
  };
}

export async function resolveGroupDefaultHref(
  session: GroupDefaultSession,
  groupKey: string
): Promise<GroupDefaultDecision> {
  const stored = await getGroupDefaultReportSafe(session.tenantId, session.userId, groupKey);
  const decided = resolveGroupDefault({
    groupKey: groupKey,
    storedReportKey: stored ? stored.reportKey : null,
    access: accessOf(session),
  });
  if (decided.stale) {
    await clearGroupDefaultReportSafe(session.tenantId, session.userId, groupKey);
  }
  return decided;
}

export async function listResolvedGroupDefaults(session: GroupDefaultSession): Promise<ResolvedGroupDefault[]> {
  const rows = await listGroupDefaultReportsSafe(session.tenantId, session.userId);
  const access = accessOf(session);
  const out: ResolvedGroupDefault[] = [];
  for (let i = 0; i < rows.length; i++) {
    const decided = resolveGroupDefault({
      groupKey: rows[i].groupKey,
      storedReportKey: rows[i].reportKey,
      access: access,
    });
    if (decided.stale) {
      await clearGroupDefaultReportSafe(session.tenantId, session.userId, rows[i].groupKey);
      continue;
    }
    if (!decided.reportKey) continue;
    out.push({
      groupKey: rows[i].groupKey,
      reportKey: decided.reportKey,
      href: decided.href,
    });
  }
  return out;
}

export function resolveStoredDefaults(
  session: GroupDefaultSession,
  rows: GroupDefaultPref[]
): ResolvedGroupDefault[] {
  const access = accessOf(session);
  const out: ResolvedGroupDefault[] = [];
  for (let i = 0; i < rows.length; i++) {
    const decided = resolveGroupDefault({
      groupKey: rows[i].groupKey,
      storedReportKey: rows[i].reportKey,
      access: access,
    });
    if (!decided.reportKey) continue;
    out.push({
      groupKey: rows[i].groupKey,
      reportKey: decided.reportKey,
      href: decided.href,
    });
  }
  return out;
}

export async function listResolvedGroupDefaultHrefs(session: GroupDefaultSession): Promise<Record<string, string>> {
  const rows = await listResolvedGroupDefaults(session);
  const map: Record<string, string> = {};
  for (let i = 0; i < rows.length; i++) map[rows[i].groupKey] = rows[i].href;
  return map;
}
