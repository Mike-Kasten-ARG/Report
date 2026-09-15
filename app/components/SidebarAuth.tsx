"use client";

import Link from "next/link";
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
    <div className="p-4 border-t border-m-border shrink-0 space-y-2">
      {!collapsed ? (
        <>
          <p className="text-xs text-m-text truncate" title={user.username}>
            {user.username}
          </p>
          <p className="text-xs text-m-text-muted truncate" title={user.tenantName || ""}>
            {user.tenantName || user.tenantCompanyTag || "No tenant"}
          </p>
          {isMaster ? (
            <>
              <Link href="/admin/users" className="block text-xs text-m-accent hover:underline">
                Admin
              </Link>
              {tenants.length > 0 ? (
                <select
                  value={currentTenantId}
                  onChange={function (e) {
                    onSwitch(e.target.value);
                  }}
                  className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-m-text focus:outline-none focus:border-m-accent"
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
            className="w-full px-2 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent"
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
          className="w-full text-xs text-m-text-muted hover:text-white"
        >
          ⎋
        </button>
      )}
      {!collapsed ? <p className="text-xs text-m-text">MCubed BI v1.0</p> : null}
    </div>
  );
}
