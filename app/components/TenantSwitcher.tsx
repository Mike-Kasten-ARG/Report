"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { tenantUiLabel, uniqueTenantsById } from "../lib/auth/tenantFilter";
import { SELECT_TENANT_API_PATH } from "../lib/auth/tenantSelection";
import { DEMO_COMPANY_NAME, overlaySisterCompany } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";
import { clearAllDashCache } from "../lib/format/dashCache";
import { ALL_TENANTS_LABEL, ALL_TENANTS_SELECTION, TENANT_QUERY_PARAM } from "../lib/tenantScopeConstants";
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
  const selected = urlTenant || (showAll && (!user || user.tenantSelection === ALL_TENANTS_SELECTION) ? ALL_TENANTS_SELECTION : currentTenantId);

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
    if (next === ALL_TENANTS_SELECTION) {
      const res = await fetch(SELECT_TENANT_API_PATH, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantSelection: ALL_TENANTS_SELECTION }),
      });
      if (!res.ok) return;
      await update({ tenantSelection: ALL_TENANTS_SELECTION });
      params.delete(TENANT_QUERY_PARAM);
      params.delete("_tenant");
    } else {
      const res = await fetch(SELECT_TENANT_API_PATH, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantSelection: next }),
      });
      if (!res.ok) return;
      const payload = await res.json().catch(function () {
        return {};
      });
      await update({
        tenantId: payload.tenantId || next,
        tenantSelection: payload.tenantSelection || next,
      });
      params.set(TENANT_QUERY_PARAM, next);
    }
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
