"use client";

import AuditTrailView from "../../components/AuditTrailView";

export default function MasterAuditTrailPage() {
  return (
    <AuditTrailView
      apiPath="/api/master-settings/audit"
      eyebrow="Master Settings"
      description="Master-visible log of who changed settings, managed users, imported data, or exported files. Events are kept for operational review (~90 days). This is not a SIEM."
      showTenantFilter={true}
      showTenantColumn={true}
    />
  );
}
