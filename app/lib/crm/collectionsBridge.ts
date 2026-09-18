/**
 * CRM account → invoice customer id (cust_num).
 *
 * Used only to resolve inform_customer_id / account_number for YTD variance.
 * Collections chrome (PTP, logo upload, Aging / Letters / Task List) lives on
 * `/collections/*` only — do not remount it on CRM account or customer detail.
 */

import { customer360Id } from "../mikes360/customerHref";

export type CrmCollectionsCustomerInput = {
  informCustomerId?: string | null;
  accountNumber?: string | null;
};

/** Invoice cust_num: inform_customer_id first, then account_number. Not nteCustomerId. */
export function crmCollectionsCustomerId(account?: CrmCollectionsCustomerInput | string | null): string {
  if (account == null) return "";
  if (typeof account === "string") return customer360Id({ customerId: account });
  const fromInform = customer360Id({ customerId: account.informCustomerId });
  if (fromInform) return fromInform;
  return customer360Id({ customerId: account.accountNumber });
}
