import {
  OPPORTUNITY_CONTACT_LOAD_ERROR,
  OPPORTUNITY_CONTACT_MISSING_ERROR,
  OPPORTUNITY_CONTACT_NEEDS_ACCOUNT_ERROR,
  opportunityContactAccountError,
} from "./accountOpportunities";
import { loadCrmContact } from "./contacts";
import { textField } from "./opportunityModel";

export type OpportunityContactGuardResult = { error: string; status: 400 | 500 };

export type OpportunityContactLoader = (
  id: string,
  opts?: { tenantId?: string | null; companyTag?: string | null }
) => Promise<{ contact: { nteCustomerId?: string | null } } | null>;

/** Next contact + account after a PATCH that touches either field. */
export function nextOpportunityContactCheck(opts: {
  fields: string[];
  parsedContactId?: string | null;
  parsedAccountId?: string | null;
  existingContactId?: string | null;
  existingAccountId?: string | null;
}): { contactId: string; nteCustomerId: string } | null {
  if (opts.fields.indexOf("contactId") < 0 && opts.fields.indexOf("nteCustomerId") < 0) return null;
  return {
    nteCustomerId:
      opts.fields.indexOf("nteCustomerId") >= 0 ? textField(opts.parsedAccountId) : textField(opts.existingAccountId),
    contactId:
      opts.fields.indexOf("contactId") >= 0 ? textField(opts.parsedContactId) : textField(opts.existingContactId),
  };
}

/**
 * Load the contact and reject ids that are missing or on another account.
 *
 * loadCrmContact is tenant-scoped (non-master tenant, or master with a selected
 * tenant), not book-scoped. Out-of-tenant ids look like a missing contact. Create
 * already requires the account in the caller's book, and PATCH checks the
 * opportunity plus any new account against the book before this guard runs. The
 * lookup only answers whether this tenant contact belongs to this account.
 */
export async function assertOpportunityContactOnAccount(opts: {
  tenantId: string;
  companyTag?: string | null;
  contactId?: string | null;
  nteCustomerId?: string | null;
  loadContact?: OpportunityContactLoader;
}): Promise<OpportunityContactGuardResult | null> {
  const contactId = textField(opts.contactId);
  if (!contactId) return null;
  const accountId = textField(opts.nteCustomerId);
  if (!accountId) return { error: OPPORTUNITY_CONTACT_NEEDS_ACCOUNT_ERROR, status: 400 };
  let loaded = null;
  try {
    const load = opts.loadContact || loadCrmContact;
    loaded = await load(contactId, { tenantId: opts.tenantId, companyTag: opts.companyTag });
  } catch (e) {
    console.error("assertOpportunityContactOnAccount: contact load failed", e);
    return { error: OPPORTUNITY_CONTACT_LOAD_ERROR, status: 500 };
  }
  const contact = loaded && loaded.contact ? loaded.contact : null;
  if (!contact) {
    return { error: opportunityContactAccountError({
      contactId: contactId,
      accountId: accountId,
      contactFound: false,
    }) || OPPORTUNITY_CONTACT_MISSING_ERROR, status: 400 };
  }
  const mismatch = opportunityContactAccountError({
    contactId: contactId,
    accountId: accountId,
    contactFound: true,
    contactAccountId: contact.nteCustomerId,
  });
  if (mismatch) return { error: mismatch, status: 400 };
  return null;
}
