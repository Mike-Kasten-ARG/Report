/**
 * Actual win date for won-by-month / won-this-month KPIs.
 *
 * Prefer the opportunity.won audit event (stage change to Won), or a probed
 * won/closed column mapped onto wonAt. Fall back to expected close (closeDate)
 * only when no win event exists — that fallback is the old bug (M.R. ELECTRIC
 * expected close Oct 18 counted as an October win despite a Sep 22 audit win).
 */

import { CRM_AUDIT_EVENT_TYPES, parseCrmAuditEventType } from "./auditModel";
import { parseDateField, textField } from "./opportunityModel";

export const OPPORTUNITY_WON_DATE_FALLBACK =
  "When no opportunity.won audit event (and no wonAt / won_date column) exists, monthly wins fall back to expected close (closeDate), then updatedAt, then createdAt.";

export type OpportunityWinDateInput = {
  id?: string;
  stage?: string | null;
  wonAt?: string | null;
  closeDate?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
};

export function opportunityWonOn(opp: OpportunityWinDateInput): string {
  const won = parseDateField(opp.wonAt || "");
  if (won) return won;
  const close = parseDateField(opp.closeDate || "");
  if (close) return close;
  const updated = parseDateField(opp.updatedAt || "");
  if (updated) return updated;
  return parseDateField(opp.createdAt || "");
}

export function wonAtByOpportunityId(
  events: Array<{
    eventType?: string | null;
    entityType?: string | null;
    entityId?: string | null;
    createdAt?: string | null;
  }>
): Record<string, string> {
  const out: Record<string, string> = {};
  const rows = Array.isArray(events) ? events : [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (parseCrmAuditEventType(row.eventType) !== CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON) continue;
    const entityType = textField(row.entityType).toLowerCase();
    if (entityType && entityType !== "opportunity") continue;
    const id = textField(row.entityId);
    const at = parseDateField(row.createdAt);
    if (!id || !at) continue;
    if (!out[id] || at < out[id]) out[id] = at;
  }
  return out;
}

export function applyOpportunityWonAt<T extends { id: string; stage?: string; wonAt?: string }>(
  opportunities: T[],
  wonAtById: Record<string, string>
): T[] {
  const map = wonAtById || {};
  const out: T[] = [];
  for (let i = 0; i < opportunities.length; i++) {
    const opp = opportunities[i];
    if (parseDateField(opp.wonAt || "")) {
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
