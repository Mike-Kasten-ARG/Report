/**
 * Win date for won-by-month / won-this-month KPIs.
 * Latest opportunity.won audit event, bucketed by calendar day in
 * America/New_York. That event wins over actual_close_date and expected
 * close. Fallback: actual_close_date when set, otherwise expected close
 * (closeDate). actual_close_date is not in schema.sql (probed optional
 * column). DATE columns (actual_close_date, close_date) treat a JS Date at
 * UTC midnight as YYYY-MM-DD so a Sep 1 win stays in September. won_at and
 * other timestamptz values still bucket in America/New_York.
 */

import { crmNyDateKey } from "./activitiesMvpModel";
import { CRM_AUDIT_EVENT_TYPES, parseCrmAuditEventType } from "./auditModel";
import { parseDateField, textField } from "./opportunityModel";

export const OPPORTUNITY_WON_DATE_FALLBACK =
  "When no opportunity.won audit event exists, monthly wins fall back to actual_close_date if set, otherwise expected close (closeDate).";

export const WON_THIS_MONTH_BY_AUDIT = "Won this month = by win date (audit).";

export type OpportunityWinDateInput = {
  id?: string;
  stage?: string | null;
  wonAt?: string | null;
  actualCloseDate?: string | null;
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

function fallbackWonOn(opp: OpportunityWinDateInput): string {
  const actual = crmWonNyDate(opp.actualCloseDate || "") || parseDateField(opp.actualCloseDate || "");
  if (actual) return actual;
  return crmWonNyDate(opp.closeDate || "") || parseDateField(opp.closeDate || "");
}

export function opportunityWonOn(
  opp: OpportunityWinDateInput,
  wonAtById?: Record<string, string> | null
): string {
  if (wonAtById) {
    const fromMap = opp.id ? wonAtById[opp.id] : "";
    if (fromMap) return crmWonNyDate(fromMap);
    return fallbackWonOn(opp);
  }
  const attached = crmWonNyDate(opp.wonAt || "");
  if (attached) return attached;
  return fallbackWonOn(opp);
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

/** Attach the latest event as wonAt. Leave actualCloseDate on the row for the no-event fallback. */
export function applyOpportunityWonAt<T extends { id: string; wonAt?: string }>(
  opportunities: T[],
  wonAtById: Record<string, string>
): T[] {
  const map = wonAtById || {};
  const out: T[] = [];
  for (let i = 0; i < opportunities.length; i++) {
    const opp = opportunities[i];
    const fromAudit = map[opp.id];
    if (fromAudit) {
      out.push(Object.assign({}, opp, { wonAt: fromAudit }));
      continue;
    }
    out.push(Object.assign({}, opp, { wonAt: "" }));
  }
  return out;
}
