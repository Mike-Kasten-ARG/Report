import { createCapturedCrmActivity, listCrmActivity } from "./activity";
import type { CrmActivityNote } from "./activityModel";
import { loadCrmContacts } from "./contacts";
import { isOpenOpportunityStage, parseOpportunityStage } from "./opportunityModel";
import { listCrmOpportunities } from "./opportunities";
import {
  mailboxCaptureTargets,
  mailboxSourceMarker,
  mailboxItemHasSource,
  matchMailboxParticipants,
  normalizeMailboxEmail,
  parseMailboxKind,
  type CrmMailboxContactHit,
  type CrmMailboxItem,
  type CrmMailboxKind,
  type CrmMailboxOppHit,
} from "./mailboxModel";

export type MailboxCaptureResult = {
  captured: CrmActivityNote[];
  skipped: number;
  unmatched: string[];
};

function itemBody(item: CrmMailboxItem, marker: string): string {
  const parts = [String(item.body || "").trim(), marker];
  if (item.occurredAt) parts.unshift("When: " + item.occurredAt);
  if (item.participants.length) parts.unshift("With: " + item.participants.join(", "));
  return parts.filter(Boolean).join("\n");
}

export async function loadMailboxMatchCatalog(tenantId: string, emails: string[]): Promise<{
  contacts: CrmMailboxContactHit[];
  opportunities: CrmMailboxOppHit[];
}> {
  const contacts: CrmMailboxContactHit[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < emails.length; i++) {
    const email = normalizeMailboxEmail(emails[i]);
    if (!email) continue;
    const page = await loadCrmContacts({
      partyType: "customer",
      contactType: "",
      name: "",
      email: email,
      q: "",
      nteCustomerId: "",
      page: 1,
      pageSize: 25,
      tenantId: tenantId,
    });
    for (let c = 0; c < page.contacts.length; c++) {
      const row = page.contacts[c];
      if (!row.id || seen[row.id]) continue;
      seen[row.id] = true;
      contacts.push({
        id: row.id,
        email: row.email,
        name: row.name,
        nteCustomerId: row.nteCustomerId,
      });
    }
  }
  const listed = await listCrmOpportunities({ tenantId: tenantId, limit: 400 });
  const opportunities: CrmMailboxOppHit[] = listed.opportunities.map(function (opp) {
    const stage = parseOpportunityStage(opp.stage);
    return {
      id: opp.id,
      name: opp.name,
      nteCustomerId: opp.nteCustomerId,
      stage: stage,
      open: isOpenOpportunityStage(stage),
    };
  });
  return { contacts: contacts, opportunities: opportunities };
}

export async function captureMailboxItems(opts: {
  tenantId: string;
  createdBy?: string | null;
  items: Array<Partial<CrmMailboxItem> & { participants?: unknown[] }>;
}): Promise<MailboxCaptureResult> {
  const captured: CrmActivityNote[] = [];
  let skipped = 0;
  const unmatched: string[] = [];
  const recent = await listCrmActivity({ tenantId: opts.tenantId, limit: 200 });

  for (let i = 0; i < opts.items.length; i++) {
    const raw = opts.items[i] || {};
    const source = String(raw.source || "ingest").trim() || "ingest";
    const sourceId = String(raw.sourceId || raw.subject || "item-" + i).trim();
    const kind: CrmMailboxKind = parseMailboxKind(raw.kind);
    const marker = mailboxSourceMarker(source, kind, sourceId);
    const already = recent.some(function (note) {
      return mailboxItemHasSource(note.body, marker);
    });
    if (already) {
      skipped += 1;
      continue;
    }
    const participants = Array.isArray(raw.participants) ? raw.participants : [];
    const catalog = await loadMailboxMatchCatalog(opts.tenantId, participants.map(normalizeMailboxEmail));
    const match = matchMailboxParticipants(participants, catalog.contacts, catalog.opportunities);
    for (let u = 0; u < match.unmatched.length; u++) {
      if (unmatched.indexOf(match.unmatched[u]) < 0) unmatched.push(match.unmatched[u]);
    }
    const targets = mailboxCaptureTargets(match);
    if (!targets.length) {
      skipped += 1;
      continue;
    }
    const item: CrmMailboxItem = {
      kind: kind,
      subject: String(raw.subject || "").trim() || (kind === "meeting" ? "Meeting" : "Email"),
      body: String(raw.body || "").trim(),
      occurredAt: String(raw.occurredAt || "").trim(),
      participants: match.emails,
      source: source === "google" || source === "microsoft" ? source : "ingest",
      sourceId: sourceId,
    };
    const body = itemBody(item, marker);
    for (let t = 0; t < targets.length; t++) {
      const target = targets[t];
      const note = await createCapturedCrmActivity({
        tenantId: opts.tenantId,
        createdBy: opts.createdBy,
        entityType: target.entityType,
        entityId: target.entityId,
        nteCustomerId: target.nteCustomerId,
        contactId: target.contactId,
        opportunityId: target.opportunityId,
        noteType: kind,
        subject: item.subject,
        body: body,
      });
      captured.push(note);
      recent.unshift(note);
    }
  }
  return { captured: captured, skipped: skipped, unmatched: unmatched };
}
