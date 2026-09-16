"use client";

import CrmActivityPanel from "./CrmActivityPanel";

/** Additive Account detail slot. Coder 2 owns Collections bridge on this page. */
export default function AccountActivitySlot({
  nteCustomerId,
  accountName,
}: {
  nteCustomerId: string;
  accountName?: string;
}) {
  if (!nteCustomerId) return null;
  return (
    <CrmActivityPanel
      entityType="account"
      entityId={nteCustomerId}
      entityName={accountName}
      nteCustomerId={nteCustomerId}
    />
  );
}
