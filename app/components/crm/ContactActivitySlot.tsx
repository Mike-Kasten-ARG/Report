"use client";

import CrmActivityPanel from "./CrmActivityPanel";

/** Additive Contact drawer slot. Coder 4 owns /crm/contacts pages. */
export default function ContactActivitySlot({
  contactId,
  contactName,
  nteCustomerId,
}: {
  contactId: string;
  contactName?: string;
  nteCustomerId?: string;
}) {
  if (!contactId) return null;
  return (
    <CrmActivityPanel
      entityType="contact"
      entityId={contactId}
      entityName={contactName}
      nteCustomerId={nteCustomerId}
      compact
    />
  );
}
