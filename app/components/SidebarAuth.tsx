"use client";

import { useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

type TenantOpt = { id: string; name: string; companyTag: string };

export default function SidebarAuth({ collapsed }: { collapsed: boolean }) {
  const { data, status, update } = useSession();
  const router = useRouter();
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const user = data && data.user;
  const isMaster = !!(user && user.isMaster);

  useEffect(() => {
    if (!isMaster) return;
    fetch("/api/auth/tenants")
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (d && Array.isArray(d.tenants)) setTenants(d.tenants);
      })
      .catch(function () {});
  }, [isMaster]);

  if (status !== "authenticated" || !user) return null;

  const currentUser = user;
  const currentTenantId = currentUser.tenantId || "";

  async function onSwitch(tenantId: string) {
    if (!tenantId || tenantId === currentTenantId) return;
    await update({ tenantId: tenantId });
    router.refresh();
  }

  return (
    <div className="p-4 border-t border-m-border shrink-0 space-y-2.5">
      {!collapsed ? (
        <>
          <p className="text-sm font-medium text-white truncate" title={user.username}>
            {user.username}
          </p>
          <p className="text-xs text-m-text-muted truncate" title={user.tenantName || ""}>
            {user.tenantName || user.tenantCompanyTag || "No tenant"}
          </p>
          {isMaster ? (
            <>
              {tenants.length > 0 ? (
                <select
                  value={currentTenantId}
                  onChange={function (e) {
                    onSwitch(e.target.value);
                  }}
                  className="ui-input"
                  title="Switch tenant"
                >
                  {tenants.map(function (t) {
                    return (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    );
                  })}
                </select>
              ) : null}
            </>
          ) : null}
          <button
            type="button"
            onClick={function () {
              signOut({ callbackUrl: "/login" });
            }}
            className="ui-btn w-full"
          >
            Sign out
          </button>
        </>
      ) : (
        <button
          type="button"
          title="Sign out"
          onClick={function () {
            signOut({ callbackUrl: "/login" });
          }}
          className="flex h-11 w-full items-center justify-center rounded-lg text-m-text-muted hover:bg-m-card hover:text-white"
        >
          ⎋
        </button>
      )}
      {!collapsed ? <p className="text-[11px] text-m-text-muted/80">MCubed BI v1.0</p> : null}
    </div>
  );
}
