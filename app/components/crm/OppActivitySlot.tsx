"use client";

import CrmActivityPanel from "./CrmActivityPanel";

/** Opportunity detail activity log on public.crm_activities. */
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
    <CrmActivityPanel
      entityType="opportunity"
      entityId={opportunityId}
      entityName={opportunityName}
      nteCustomerId={nteCustomerId}
      opportunityId={opportunityId}
    />
  );
}
