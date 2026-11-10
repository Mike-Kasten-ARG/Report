"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { tenantSwitcherSelectPromptVisible, tenantUiLabel, uniqueTenantsById } from "../lib/auth/tenantFilter";
import { switchSessionTenant } from "../lib/auth/tenantSelection";
import { DEMO_COMPANY_NAME, overlaySisterCompany } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";
import { clearAllDashCache } from "../lib/format/dashCache";
import {
  ALL_TENANTS_LABEL,
  ALL_TENANTS_SELECTION,
  applyTenantToSearchParams,
} from "../lib/tenantScopeConstants";
import { commitLiveSearchParams, hrefFromSearchParams, liveSearchParams } from "../lib/urlSearchMerge";
import { useTenantFilterValue } from "../lib/useTenantScope";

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
  const pathname = usePathname() || "";
  const searchParams = useSearchParams();
  const urlTenant = useTenantFilterValue();
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const user = data && data.user;
  const isMaster = !!(user && user.isMaster);
  const forceDemo = !!(user && user.forceDemo);
  const currentTenantId = (user && user.tenantId) || "";
  const showAll = !isMaster && !forceDemo && !demoMode && tenants.length > 1;
  const selected = isMaster
    ? currentTenantId
    : urlTenant || (showAll && (!user || user.tenantSelection === ALL_TENANTS_SELECTION) ? ALL_TENANTS_SELECTION : currentTenantId);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    fetch("/api/auth/tenants")
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (cancelled) return;
        if (d && Array.isArray(d.tenants)) setTenants(uniqueTenantsById(d.tenants));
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

  async function onSwitch(next: string) {
    if (!next || next === selected) return;
    clearAllDashCache();
    const params = liveSearchParams(searchParams);
    const switched = await switchSessionTenant({
      nextId: next,
      isMaster: isMaster,
      updateSession: update,
    });
    if (!switched.ok) return;
    applyTenantToSearchParams(params, switched.urlTenant);
    commitLiveSearchParams(params);
    router.replace(hrefFromSearchParams(pathname, params));
    router.refresh();
  }

  return (
    <select
      value={selected}
      onChange={function (e) {
        onSwitch(e.target.value);
      }}
      className={className || "ui-input"}
      title="Switch tenant"
    >
      {tenantSwitcherSelectPromptVisible(selected) ? (
        <option value="" disabled>
          Select a tenant
        </option>
      ) : null}
      {showAll ? <option value={ALL_TENANTS_SELECTION}>{ALL_TENANTS_LABEL}</option> : null}
      {uniqueTenantsById(tenants).map(function (t) {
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
