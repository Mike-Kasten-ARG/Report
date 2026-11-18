/**
 * Pure CRM Predict item builders. Same makePrediction contract as BI.
 * No CRM_DATABASE_URL / Neon imports — tests stay offline.
 */

import { nyToday } from "../collections/aging";
import { crmAccountHref } from "../crm/accountsRoutes";
import { crmContactDetailHref } from "../crm/routes";
import { isOpenOpportunityStage } from "../crm/opportunityModel";
import { crmOpportunityHref, CRM_QUOTES_HREF } from "../crm/opportunityRoutes";
import { crmProspectHref } from "../crm/prospectRoutes";
import { makePrediction } from "./format";
import {
  accountHoldScore,
  contactGapScore,
  dateLabel,
  daysLabel,
  limitPredictions,
  moneyLabel,
  pipelineSlipScore,
  prospectStallScore,
  classifyQuoteExpiry,
  quoteExpiryScore,
} from "./rules";
import type { Prediction } from "./types";

export function todayYmd(now?: Date) {
  return nyToday(now);
}

function ymdOf(value: string) {
  const raw = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toISOString().slice(0, 10);
}

function daysBetween(fromYmd: string, toYmd: string): number | null {
  const start = Date.parse(fromYmd + "T00:00:00.000Z");
  const end = Date.parse(toYmd + "T00:00:00.000Z");
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86400000);
}

export function predictCrmPipelineSlip(
  opportunities: Array<{
    id?: string;
    name?: string;
    stage?: string;
    amount?: number | null;
    closeDate?: string;
    createdAt?: string;
    accountName?: string;
    nteCustomerId?: string;
    owner?: string;
    probability?: number | null;
    quoteCount?: number;
  }>,
  today = todayYmd()
): Prediction[] {
  const out: Prediction[] = [];
  for (let i = 0; i < opportunities.length; i++) {
    const row = opportunities[i];
    const stage = String(row.stage || "");
    if (!isOpenOpportunityStage(stage)) continue;
    const close = ymdOf(String(row.closeDate || ""));
    const created = ymdOf(String(row.createdAt || ""));
    const daysToClose = close ? daysBetween(today, close) : null;
    const ageDays = created ? daysBetween(created, today) : null;
    const amount = Number(row.amount) || 0;
    const score = pipelineSlipScore({
      stage: stage,
      daysToClose: daysToClose,
      ageDays: ageDays,
      amount: amount,
      probability: row.probability == null ? null : Number(row.probability),
      quoteCount: Number(row.quoteCount) || 0,
    });
    if (score < 50) continue;
    const id = String(row.id || "");
    const name = String(row.name || id || "Opportunity");
    const account = String(row.accountName || row.nteCustomerId || "account");
    const slip =
      daysToClose != null && daysToClose < 0
        ? daysLabel(Math.abs(daysToClose)) + " past close"
        : daysToClose != null
          ? "close in " + daysLabel(daysToClose)
          : ageDays != null
            ? "open " + daysLabel(ageDays) + " with no close date"
            : "no close date";
    out.push(
      makePrediction({
        type: "crm_pipeline_slip",
        typeLabel: "Pipeline slip / aging opps",
        subjectKey: id || name,
        title: "Forecast pipeline slip · " + name,
        forecast:
          name +
          " on " +
          account +
          " looks likely to slip if it stays in " +
          stage +
          " (" +
          slip +
          ").",
        confidencePct: score,
        drivers: [
          "Stage " + stage + (row.probability != null ? " · win " + String(row.probability) + "%" : ""),
          close ? "Close " + close + " · " + slip : slip,
          "Amount " + moneyLabel(amount) + (row.owner ? " · owner " + String(row.owner) : ""),
        ],
        action: "Open the opportunity and move the close or next step.",
        href: crmOpportunityHref(id),
        subject: { kind: "opportunity", key: id, name: name },
        metrics: {
          amount: amount,
          daysToClose: daysToClose,
          ageDays: ageDays,
          probability: row.probability == null ? null : Number(row.probability),
        },
      })
    );
  }
  return limitPredictions(out);
}

export function predictCrmQuoteExpiry(
  quotes: Array<{
    id?: string;
    quoteNumber?: string;
    name?: string;
    amount?: number | null;
    status?: string;
    validUntil?: string;
    opportunityId?: string;
    opportunityName?: string;
    opportunityHref?: string;
  }>,
  today = todayYmd()
): Prediction[] {
  const out: Prediction[] = [];
  for (let i = 0; i < quotes.length; i++) {
    const row = quotes[i];
    const until = ymdOf(String(row.validUntil || ""));
    const daysToExpiry = until ? daysBetween(today, until) : null;
    // Expiry risk is future-only: expiry date >= today and inside the window.
    if (classifyQuoteExpiry(daysToExpiry) !== "future_risk") continue;
    const score = quoteExpiryScore({
      daysToExpiry: daysToExpiry,
      status: String(row.status || ""),
    });
    if (score < 50) continue;
    const id = String(row.id || "");
    const label = String(row.quoteNumber || row.name || id || "Quote");
    const opp = String(row.opportunityName || row.opportunityId || "pipeline");
    const when = until ? "expires " + dateLabel(until) : "has no valid-until";
    out.push(
      makePrediction({
        type: "crm_quote_expiry",
        typeLabel: "Quote expiry risk",
        subjectKey: id || label,
        title: "Forecast quote expiry · " + label,
        forecast: label + " for " + opp + " is forecast to lapse (" + when + ") before it converts.",
        confidencePct: score,
        drivers: [
          "Status " + (String(row.status || "open") || "open"),
          until ? "Valid until " + dateLabel(until) : "No valid-until date",
          "Amount " + moneyLabel(Number(row.amount) || 0),
        ],
        action: "Open Quotes and chase before the date lapses.",
        href: String(row.opportunityHref || crmOpportunityHref(String(row.opportunityId || "")) || CRM_QUOTES_HREF),
        subject: { kind: "quote", key: id, name: label },
        metrics: { amount: Number(row.amount) || 0, daysToExpiry: daysToExpiry },
      })
    );
  }
  return limitPredictions(out);
}

export function predictCrmAccountHold(
  accounts: Array<{
    nteCustomerId?: string;
    name?: string;
    accountNumber?: string;
    creditHold?: boolean;
    status?: string;
  }>,
  opportunities: Array<{
    nteCustomerId?: string;
    stage?: string;
    amount?: number | null;
  }>
): Prediction[] {
  const openByAccount: Record<string, { count: number; amount: number }> = {};
  for (let i = 0; i < opportunities.length; i++) {
    const opp = opportunities[i];
    if (!isOpenOpportunityStage(String(opp.stage || ""))) continue;
    const key = String(opp.nteCustomerId || "").trim();
    if (!key) continue;
    if (!openByAccount[key]) openByAccount[key] = { count: 0, amount: 0 };
    openByAccount[key].count += 1;
    openByAccount[key].amount += Number(opp.amount) || 0;
  }
  const out: Prediction[] = [];
  for (let i = 0; i < accounts.length; i++) {
    const row = accounts[i];
    const id = String(row.nteCustomerId || "").trim();
    const open = (id && openByAccount[id]) || { count: 0, amount: 0 };
    const score = accountHoldScore({
      creditHold: row.creditHold === true,
      openOppCount: open.count,
      openOppAmount: open.amount,
    });
    if (score < 50) continue;
    const name = String(row.name || row.accountNumber || id || "Account");
    out.push(
      makePrediction({
        type: "crm_account_hold",
        typeLabel: "Credit-hold stall",
        subjectKey: id || name,
        title: "Forecast credit-hold stall · " + name,
        forecast:
          name +
          " is on credit hold — open pipeline is forecast to stall until credit clears" +
          (open.count ? " (" + String(open.count) + " open opp" + (open.count === 1 ? "" : "s") + ")" : "") +
          ".",
        confidencePct: score,
        drivers: [
          "Credit hold on " + (String(row.accountNumber || id) || name),
          open.count
            ? "Open pipeline " + moneyLabel(open.amount) + " · " + String(open.count) + " opp" + (open.count === 1 ? "" : "s")
            : "No open opportunities tied to this account yet",
          row.status ? "Account status " + String(row.status) : "Account on hold",
        ],
        action: "Open the account and clear hold before the pipeline slips.",
        href: crmAccountHref(id),
        subject: { kind: "account", key: id, name: name },
        metrics: { openOppCount: open.count, openOppAmount: open.amount },
      })
    );
  }
  return limitPredictions(out);
}

export function predictCrmProspectStall(
  prospects: Array<{
    id?: string;
    companyName?: string;
    contactName?: string;
    email?: string;
    phone?: string;
    status?: string;
    opportunityId?: string;
    createdAt?: string;
    href?: string;
  }>,
  today = todayYmd()
): Prediction[] {
  const out: Prediction[] = [];
  for (let i = 0; i < prospects.length; i++) {
    const row = prospects[i];
    const created = ymdOf(String(row.createdAt || ""));
    const ageDays = created ? daysBetween(created, today) : null;
    const score = prospectStallScore({
      status: String(row.status || ""),
      ageDays: ageDays,
      hasEmail: !!String(row.email || "").trim(),
      hasPhone: !!String(row.phone || "").trim(),
      hasOpportunity: !!String(row.opportunityId || "").trim(),
    });
    if (score < 50) continue;
    const id = String(row.id || "");
    const name = String(row.companyName || id || "Prospect");
    out.push(
      makePrediction({
        type: "crm_prospect_stall",
        typeLabel: "Stalled prospects",
        subjectKey: id || name,
        title: "Forecast prospect stall · " + name,
        forecast:
          name +
          " has sat open" +
          (ageDays != null ? " " + daysLabel(ageDays) : "") +
          " and is forecast to stall without a convert-or-close next step.",
        confidencePct: score,
        drivers: [
          ageDays != null ? "Open " + daysLabel(ageDays) + (created ? " since " + created : "") : "Open prospect",
          row.contactName ? "Contact " + String(row.contactName) : "No named contact",
          String(row.opportunityId || "").trim() ? "Already linked to an opportunity" : "Not converted to an account/opp yet",
        ],
        action: "Open the prospect and convert or close it.",
        href: String(row.href || crmProspectHref(id)),
        subject: { kind: "prospect", key: id, name: name },
        metrics: { ageDays: ageDays },
      })
    );
  }
  return limitPredictions(out);
}

export function predictCrmContactGap(
  opportunities: Array<{
    id?: string;
    name?: string;
    stage?: string;
    contactId?: string;
    nteCustomerId?: string;
    accountName?: string;
  }>,
  contacts: Array<{
    id?: string;
    name?: string;
    email?: string;
    phone?: string;
    nteCustomerId?: string;
  }>
): Prediction[] {
  const usableByAccount: Record<string, boolean> = {};
  const openAccount: Record<string, true> = {};
  const thinContacts: Array<{ id: string; name: string; nteCustomerId: string }> = [];
  for (let i = 0; i < opportunities.length; i++) {
    const account = String(opportunities[i].nteCustomerId || "").trim();
    if (account && isOpenOpportunityStage(String(opportunities[i].stage || ""))) {
      openAccount[account] = true;
    }
  }
  for (let i = 0; i < contacts.length; i++) {
    const row = contacts[i];
    const account = String(row.nteCustomerId || "").trim();
    const email = !!String(row.email || "").trim();
    const phone = !!String(row.phone || "").trim();
    if (account && (email || phone)) usableByAccount[account] = true;
    if (!email && !phone && (!account || openAccount[account])) {
      thinContacts.push({
        id: String(row.id || ""),
        name: String(row.name || row.id || "Contact"),
        nteCustomerId: account,
      });
    }
  }
  const out: Prediction[] = [];
  const seenOpp: Record<string, true> = {};
  for (let i = 0; i < opportunities.length; i++) {
    const row = opportunities[i];
    const stage = String(row.stage || "");
    if (!isOpenOpportunityStage(stage)) continue;
    const contactId = String(row.contactId || "").trim();
    const account = String(row.nteCustomerId || "").trim();
    const hasUsable = !!(account && usableByAccount[account]);
    const score = contactGapScore({
      openOpp: true,
      hasContactId: !!contactId,
      hasEmail: hasUsable,
      hasPhone: hasUsable,
    });
    if (score < 50) continue;
    const id = String(row.id || "");
    if (id && seenOpp[id]) continue;
    if (id) seenOpp[id] = true;
    const name = String(row.name || id || "Opportunity");
    out.push(
      makePrediction({
        type: "crm_contact_gap",
        typeLabel: "Contact coverage gaps",
        subjectKey: id || name,
        title: "Forecast contact gap · " + name,
        forecast:
          name +
          (row.accountName ? " on " + String(row.accountName) : "") +
          " has no usable contact — the deal is forecast to go quiet.",
        confidencePct: score,
        drivers: [
          contactId ? "Opportunity has a contact id but no email/phone on file" : "Opportunity has no contact attached",
          account ? "Account " + (String(row.accountName || account)) : "No account on the opportunity",
          "Stage " + stage,
        ],
        action: "Open Contacts and attach a reachable person.",
        href: crmOpportunityHref(id),
        subject: { kind: "opportunity", key: id, name: name },
      })
    );
  }
  for (let i = 0; i < thinContacts.length && out.length < 8; i++) {
    const row = thinContacts[i];
    if (!row.id) continue;
    const score = contactGapScore({
      openOpp: true,
      hasContactId: true,
      hasEmail: false,
      hasPhone: false,
    });
    if (score < 50) continue;
    out.push(
      makePrediction({
        type: "crm_contact_gap",
        typeLabel: "Contact coverage gaps",
        subjectKey: "contact:" + row.id,
        title: "Forecast contact gap · " + row.name,
        forecast: row.name + " has no email or phone — outreach is forecast to stall.",
        confidencePct: score,
        drivers: [
          "Missing email and phone",
          row.nteCustomerId ? "Account " + row.nteCustomerId : "No account on the contact",
        ],
        action: "Open the contact and add a reachable email or phone.",
        href: crmContactDetailHref(row.id),
        subject: { kind: "contact", key: row.id, name: row.name },
      })
    );
  }
  return limitPredictions(out);
}

