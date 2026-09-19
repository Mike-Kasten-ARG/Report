"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { tenantUiLabel } from "../lib/auth/tenantFilter";
import { DEMO_COMPANY_NAME, overlaySisterCompany } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";
import { clearAllDashCache } from "../lib/format/dashCache";

type TenantOpt = { id: string; name: string; companyTag: string; displayLabel?: string };

export default function TenantSwitcher({
  className,
  showWhenSingleForMaster = true,
}: {
  className?: string;
  showWhenSingleForMaster?: boolean;
}) {
  const { data, status, update } = useSession();
  const { enabled: demoMode } = useDemoMode();
  const router = useRouter();
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const user = data && data.user;
  const isMaster = !!(user && user.isMaster);
  const currentTenantId = (user && user.tenantId) || "";

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    fetch("/api/auth/tenants")
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (cancelled) return;
        if (d && Array.isArray(d.tenants)) setTenants(d.tenants);
      })
      .catch(function () {});
    return function () {
      cancelled = true;
    };
  }, [status]);

  if (status !== "authenticated" || !user) return null;

  const show = isMaster
    ? tenants.length > 0 && (showWhenSingleForMaster || tenants.length > 1)
    : tenants.length > 1;
  if (!show) return null;

  async function onSwitch(tenantId: string) {
    if (!tenantId || tenantId === currentTenantId) return;
    clearAllDashCache();
    await update({ tenantId: tenantId });
    router.refresh();
  }

  return (
    <select
      value={currentTenantId}
      onChange={function (e) {
        onSwitch(e.target.value);
      }}
      className={className || "ui-input"}
      title="Switch tenant"
    >
      {tenants.map(function (t) {
        const label = demoMode
          ? t.id === currentTenantId
            ? DEMO_COMPANY_NAME
            : overlaySisterCompany(t.id)
          : tenantUiLabel(t);
        return (
          <option key={t.id} value={t.id}>
            {label}
          </option>
        );
      })}
    </select>
  );
}
