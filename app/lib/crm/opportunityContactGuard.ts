import { opportunityContactAccountError } from "./accountOpportunities";
import { loadCrmContact } from "./contacts";
import { textField } from "./opportunityModel";

/** Load the contact and reject ids that are missing or on another account. */
export async function assertOpportunityContactOnAccount(opts: {
  tenantId: string;
  contactId?: string | null;
  nteCustomerId?: string | null;
}): Promise<string> {
  const contactId = textField(opts.contactId);
  if (!contactId) return "";
  const accountId = textField(opts.nteCustomerId);
  const needsAccount = opportunityContactAccountError({
    contactId: contactId,
    accountId: accountId,
  });
  if (needsAccount) return needsAccount;
  let loaded = null;
  try {
    loaded = await loadCrmContact(contactId, { tenantId: opts.tenantId });
  } catch {
    loaded = null;
  }
  const contact = loaded && loaded.contact ? loaded.contact : null;
  return opportunityContactAccountError({
    contactId: contactId,
    accountId: accountId,
    contactFound: !!contact,
    contactAccountId: contact ? contact.nteCustomerId : "",
  });
}
