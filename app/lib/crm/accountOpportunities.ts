import { crmDisplayLabel } from "./userFacing";
import {
  isOpenOpportunityStage,
  textField,
  type CrmOpportunity,
} from "./opportunityModel";

export const CRM_ACCOUNT_RECENT_CLOSED_LIMIT = 8;
export const CRM_OPPORTUNITY_CONTACT_PAGE_SIZE = 80;

export type AccountOpportunityLists = {
  open: CrmOpportunity[];
  recentClosed: CrmOpportunity[];
  rows: CrmOpportunity[];
};

export type OpportunityContactChoice = {
  id: string;
  name: string;
  email?: string;
  title?: string;
  nteCustomerId?: string;
};

export function opportunityMatchesAccount(
  row: Pick<CrmOpportunity, "nteCustomerId">,
  nteCustomerId?: string | null
): boolean {
  const accountId = textField(nteCustomerId);
  if (!accountId) return false;
  return textField(row.nteCustomerId) === accountId;
}

function recencyKey(row: Pick<CrmOpportunity, "closeDate" | "updatedAt">): string {
  return textField(row.closeDate) || textField(row.updatedAt);
}

function compareOpenAccountOpportunity(a: CrmOpportunity, b: CrmOpportunity): number {
  const aClose = textField(a.closeDate) || "9999-12-31";
  const bClose = textField(b.closeDate) || "9999-12-31";
  if (aClose !== bClose) return aClose < bClose ? -1 : 1;
  return textField(a.name).localeCompare(textField(b.name));
}

function compareClosedAccountOpportunity(a: CrmOpportunity, b: CrmOpportunity): number {
  const aKey = recencyKey(a);
  const bKey = recencyKey(b);
  if (aKey !== bKey) return aKey > bKey ? -1 : 1;
  return textField(a.name).localeCompare(textField(b.name));
}

/** Open deals first (soonest close), then a short recent-closed tail. */
export function selectAccountOpportunities(
  opportunities: CrmOpportunity[] | null | undefined,
  nteCustomerId?: string | null,
  opts?: { closedLimit?: number }
): AccountOpportunityLists {
  const accountId = textField(nteCustomerId);
  const matched: CrmOpportunity[] = [];
  const rows = Array.isArray(opportunities) ? opportunities : [];
  for (let i = 0; i < rows.length; i++) {
    if (opportunityMatchesAccount(rows[i], accountId)) matched.push(rows[i]);
  }
  const open = matched.filter(function (row) {
    return isOpenOpportunityStage(row.stage);
  });
  open.sort(compareOpenAccountOpportunity);
  const closed = matched.filter(function (row) {
    return !isOpenOpportunityStage(row.stage);
  });
  closed.sort(compareClosedAccountOpportunity);
  const limit =
    opts && Number.isFinite(opts.closedLimit) && (opts.closedLimit as number) >= 0
      ? Math.floor(opts.closedLimit as number)
      : CRM_ACCOUNT_RECENT_CLOSED_LIMIT;
  const recentClosed = closed.slice(0, limit);
  return {
    open: open,
    recentClosed: recentClosed,
    rows: open.concat(recentClosed),
  };
}

export function opportunityContactMatchesQuery(
  contact: OpportunityContactChoice,
  q?: string | null
): boolean {
  const needle = textField(q).toLowerCase();
  if (!needle) return true;
  return (
    textField(contact.name).toLowerCase().indexOf(needle) >= 0 ||
    textField(contact.email).toLowerCase().indexOf(needle) >= 0 ||
    textField(contact.title).toLowerCase().indexOf(needle) >= 0
  );
}

export function opportunityContactOnAccount(
  contact: Pick<OpportunityContactChoice, "nteCustomerId"> | null | undefined,
  nteCustomerId?: string | null
): boolean {
  const accountId = textField(nteCustomerId);
  if (!accountId) return false;
  if (!contact) return false;
  const contactAccount = textField(contact.nteCustomerId);
  if (!contactAccount) return false;
  return contactAccount === accountId;
}

/** Reset when the account changes unless the contact still belongs to the new account. */
export function contactIdAfterAccountChange(opts: {
  previousAccountId?: string | null;
  nextAccountId?: string | null;
  contactId?: string | null;
  contactAccountId?: string | null;
}): string {
  const next = textField(opts.nextAccountId);
  const contactId = textField(opts.contactId);
  if (!next || !contactId) return "";
  if (textField(opts.previousAccountId) === next) return contactId;
  if (textField(opts.contactAccountId) === next) return contactId;
  return "";
}

export function opportunityContactLabel(contact: OpportunityContactChoice | null | undefined): string {
  if (!contact) return "";
  return crmDisplayLabel(contact.name, contact.email, "Contact");
}

export const OPPORTUNITY_CONTACT_ACCOUNT_ERROR = "That contact does not belong to this account.";
export const OPPORTUNITY_CONTACT_MISSING_ERROR = "That contact was not found.";
export const OPPORTUNITY_CONTACT_NEEDS_ACCOUNT_ERROR = "Choose an account before saving a contact.";
export const OPPORTUNITY_CONTACT_LOAD_ERROR = "Failed to verify the contact.";

/** Pure create/update guard. Empty contactId is allowed (clear / omit). */
export function opportunityContactAccountError(opts: {
  contactId?: string | null;
  accountId?: string | null;
  contactAccountId?: string | null;
  contactFound?: boolean;
}): string {
  const contactId = textField(opts.contactId);
  if (!contactId) return "";
  const accountId = textField(opts.accountId);
  if (!accountId) return OPPORTUNITY_CONTACT_NEEDS_ACCOUNT_ERROR;
  if (opts.contactFound === false) return OPPORTUNITY_CONTACT_MISSING_ERROR;
  if (textField(opts.contactAccountId) !== accountId) return OPPORTUNITY_CONTACT_ACCOUNT_ERROR;
  return "";
}

export function opportunityContactDetailLines(contact: {
  name?: string | null;
  title?: string | null;
  phone?: string | null;
  email?: string | null;
} | null | undefined): { name: string; title: string; phone: string } | null {
  if (!contact) return null;
  const name = opportunityContactLabel({
    id: "x",
    name: textField(contact.name),
    email: textField(contact.email),
  });
  return {
    name: name,
    title: textField(contact.title),
    phone: textField(contact.phone),
  };
}
