"use client";

import AuditTrailView from "../../components/AuditTrailView";

export default function TenantAuditTrailPage() {
  return (
    <AuditTrailView
      apiPath="/api/settings/audit"
      eyebrow="Workspace"
      description="Log of who changed settings, managed users, imported data, or exported files in this tenant. Events are kept for operational review (~90 days). This is not a SIEM."
      showTenantFilter={false}
      showTenantColumn={false}
    />
  );
}
