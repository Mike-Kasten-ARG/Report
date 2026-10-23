/**
 * Win date for won-by-month / won-this-month KPIs.
 * Latest opportunity.won audit event, bucketed by calendar day in
 * America/New_York. Falls back to expected close (closeDate) only when
 * no win event exists.
 */

import { crmNyDateKey } from "./activitiesMvpModel";
import { CRM_AUDIT_EVENT_TYPES, parseCrmAuditEventType } from "./auditModel";
import { parseDateField, textField } from "./opportunityModel";

export const OPPORTUNITY_WON_DATE_FALLBACK =
  "When no opportunity.won audit event exists, monthly wins fall back to expected close (closeDate).";

export type OpportunityWinDateInput = {
  id?: string;
  stage?: string | null;
  wonAt?: string | null;
  closeDate?: string | null;
};

/** America/New_York calendar date, then YYYY-MM month bucket. */
export function crmWonNyDate(value: unknown): string {
  return crmNyDateKey(value);
}

export function crmWonNyMonth(value: unknown): string {
  const day = crmWonNyDate(value);
  return day.length >= 7 ? day.slice(0, 7) : "";
}

export function opportunityWonOn(
  opp: OpportunityWinDateInput,
  wonAtById?: Record<string, string> | null
): string {
  const fromMap = opp.id && wonAtById ? wonAtById[opp.id] : "";
  const won = crmWonNyDate(fromMap || opp.wonAt || "");
  if (won) return won;
  return crmWonNyDate(opp.closeDate || "") || parseDateField(opp.closeDate || "");
}

export function opportunityWonMonth(
  opp: OpportunityWinDateInput,
  wonAtById?: Record<string, string> | null
): string {
  return crmWonNyMonth(opportunityWonOn(opp, wonAtById));
}

/** Latest opportunity.won per id (re-won after Lost). Values are NY date keys. */
export function wonAtByOpportunityId(
  events: Array<{
    eventType?: string | null;
    entityType?: string | null;
    entityId?: string | null;
    createdAt?: string | null;
  }>
): Record<string, string> {
  const latestIso: Record<string, string> = {};
  const rows = Array.isArray(events) ? events : [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (parseCrmAuditEventType(row.eventType) !== CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON) continue;
    const entityType = textField(row.entityType).toLowerCase();
    if (entityType && entityType !== "opportunity") continue;
    const id = textField(row.entityId);
    const iso = textField(row.createdAt);
    if (!id || !iso) continue;
    if (!latestIso[id] || iso > latestIso[id]) latestIso[id] = iso;
  }
  const out: Record<string, string> = {};
  const ids = Object.keys(latestIso);
  for (let i = 0; i < ids.length; i++) {
    out[ids[i]] = crmWonNyDate(latestIso[ids[i]]);
  }
  return out;
}

export function applyOpportunityWonAt<T extends { id: string; wonAt?: string }>(
  opportunities: T[],
  wonAtById: Record<string, string>
): T[] {
  const map = wonAtById || {};
  const out: T[] = [];
  for (let i = 0; i < opportunities.length; i++) {
    const opp = opportunities[i];
    if (crmWonNyDate(opp.wonAt || "")) {
      out.push(opp);
      continue;
    }
    const fromAudit = map[opp.id];
    if (fromAudit) {
      out.push(Object.assign({}, opp, { wonAt: fromAudit }));
      continue;
    }
    out.push(opp);
  }
  return out;
}
