/**
 * Email + calendar auto-capture against CRM accounts and opportunities.
 * Matching is email-in / email-out. Persist writes public.crm_activities.
 * Do not ALTER NTE_*.
 */

export const CRM_MAILBOX_HREF = "/crm/mailbox";
export const CRM_MAILBOX_API = "/api/crm/mailbox";
export const CRM_MAILBOX_TABLE = "public.crm_mailbox_connection";

export const CRM_MAILBOX_PROVIDERS = ["google", "microsoft"] as const;
export type CrmMailboxProvider = (typeof CRM_MAILBOX_PROVIDERS)[number];

export const CRM_MAILBOX_KINDS = ["email", "meeting"] as const;
export type CrmMailboxKind = (typeof CRM_MAILBOX_KINDS)[number];

export type CrmMailboxContactHit = {
  id: string;
  email: string;
  name: string;
  nteCustomerId: string;
};

export type CrmMailboxOppHit = {
  id: string;
  name: string;
  nteCustomerId: string;
  stage: string;
  open: boolean;
};

export type CrmMailboxMatch = {
  emails: string[];
  contactIds: string[];
  accountIds: string[];
  opportunityIds: string[];
  unmatched: string[];
};

export type CrmMailboxItem = {
  kind: CrmMailboxKind;
  subject: string;
  body: string;
  occurredAt: string;
  participants: string[];
  source: CrmMailboxProvider | "ingest";
  sourceId: string;
};

export function normalizeMailboxEmail(value: unknown): string {
  return String(value == null ? "" : value)
    .trim()
    .toLowerCase()
    .replace(/^mailto:/i, "");
}

export function parseMailboxProvider(value: unknown): CrmMailboxProvider | null {
  const raw = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  if (raw === "google" || raw === "gmail" || raw === "gcal") return "google";
  if (raw === "microsoft" || raw === "outlook" || raw === "office365" || raw === "graph") return "microsoft";
  return null;
}

export function parseMailboxKind(value: unknown): CrmMailboxKind {
  const raw = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  if (raw === "meeting" || raw === "event" || raw === "calendar") return "meeting";
  return "email";
}

export function mailboxSourceMarker(source: string, kind: CrmMailboxKind, sourceId: string): string {
  const src = String(source || "ingest")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "")
    .slice(0, 32) || "ingest";
  const id = String(sourceId || "")
    .trim()
    .replace(/[\[\]]+/g, "")
    .slice(0, 160);
  return "[mcubed-src:" + src + ":" + kind + ":" + id + "]";
}

export function mailboxItemHasSource(body: unknown, marker: string): boolean {
  return String(body || "").indexOf(marker) >= 0;
}

export function matchMailboxParticipants(
  participants: unknown[],
  contacts: CrmMailboxContactHit[],
  opportunities: CrmMailboxOppHit[]
): CrmMailboxMatch {
  const emails: string[] = [];
  const unmatched: string[] = [];
  const contactIds: string[] = [];
  const accountIds: string[] = [];
  const seenEmail: Record<string, true> = {};
  const seenContact: Record<string, true> = {};
  const seenAccount: Record<string, true> = {};

  for (let i = 0; i < participants.length; i++) {
    const email = normalizeMailboxEmail(participants[i]);
    if (!email || email.indexOf("@") < 0 || seenEmail[email]) continue;
    seenEmail[email] = true;
    emails.push(email);
    let hit = false;
    for (let c = 0; c < contacts.length; c++) {
      if (normalizeMailboxEmail(contacts[c].email) !== email) continue;
      hit = true;
      if (contacts[c].id && !seenContact[contacts[c].id]) {
        seenContact[contacts[c].id] = true;
        contactIds.push(contacts[c].id);
      }
      const account = String(contacts[c].nteCustomerId || "").trim();
      if (account && !seenAccount[account]) {
        seenAccount[account] = true;
        accountIds.push(account);
      }
    }
    if (!hit) unmatched.push(email);
  }

  const opportunityIds: string[] = [];
  const seenOpp: Record<string, true> = {};
  for (let a = 0; a < accountIds.length; a++) {
    const open: string[] = [];
    for (let o = 0; o < opportunities.length; o++) {
      const opp = opportunities[o];
      if (!opp.open) continue;
      if (String(opp.nteCustomerId || "").trim() !== accountIds[a]) continue;
      if (!opp.id || seenOpp[opp.id]) continue;
      open.push(opp.id);
    }
    if (open.length === 1) {
      seenOpp[open[0]] = true;
      opportunityIds.push(open[0]);
    }
  }

  return {
    emails: emails,
    contactIds: contactIds,
    accountIds: accountIds,
    opportunityIds: opportunityIds,
    unmatched: unmatched,
  };
}

export function mailboxCaptureTargets(match: CrmMailboxMatch): Array<{
  entityType: "account" | "contact" | "opportunity";
  entityId: string;
  nteCustomerId: string;
  opportunityId: string;
  contactId: string;
}> {
  const out: Array<{
    entityType: "account" | "contact" | "opportunity";
    entityId: string;
    nteCustomerId: string;
    opportunityId: string;
    contactId: string;
  }> = [];
  if (match.opportunityIds.length) {
    for (let i = 0; i < match.opportunityIds.length; i++) {
      const oppId = match.opportunityIds[i];
      out.push({
        entityType: "opportunity",
        entityId: oppId,
        nteCustomerId: match.accountIds[0] || "",
        opportunityId: oppId,
        contactId: match.contactIds[0] || "",
      });
    }
    return out;
  }
  if (match.accountIds.length) {
    for (let i = 0; i < match.accountIds.length; i++) {
      out.push({
        entityType: "account",
        entityId: match.accountIds[i],
        nteCustomerId: match.accountIds[i],
        opportunityId: "",
        contactId: match.contactIds[0] || "",
      });
    }
    return out;
  }
  if (match.contactIds.length) {
    out.push({
      entityType: "contact",
      entityId: match.contactIds[0],
      nteCustomerId: "",
      opportunityId: "",
      contactId: match.contactIds[0],
    });
  }
  return out;
}
