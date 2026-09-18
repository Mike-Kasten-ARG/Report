"use client";

import CrmFollowUpPanel from "./CrmFollowUpPanel";

/** Account detail follow-up log on GET/POST /api/crm/accounts/[id]/activities. */
export default function AccountActivitySlot({
  nteCustomerId,
  accountName,
}: {
  nteCustomerId: string;
  accountName?: string;
}) {
  if (!nteCustomerId) return null;
  return <CrmFollowUpPanel accountCustNum={nteCustomerId} entityName={accountName} />;
}
