"use client";

import CrmFollowUpPanel from "./CrmFollowUpPanel";

/** Opportunity detail activity log on GET/POST /api/crm/opportunities/[id]/activities. */
export default function OppActivitySlot({
  opportunityId,
  opportunityName,
  nteCustomerId,
}: {
  opportunityId: string;
  opportunityName?: string;
  nteCustomerId?: string;
}) {
  if (!opportunityId) return null;
  return (
    <CrmFollowUpPanel
      accountCustNum={nteCustomerId || ""}
      opportunityId={opportunityId}
      entityName={opportunityName}
    />
  );
}
