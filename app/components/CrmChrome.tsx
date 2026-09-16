"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { CRM_NAV, crmNavActive } from "../lib/crm/nav";
import ProductSwitcher from "./ProductSwitcher";

type TenantOpt = { id: string; name: string; companyTag: string };

function CrmSessionControls() {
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

  const currentTenantId = user.tenantId || "";

  async function onSwitch(tenantId: string) {
    if (!tenantId || tenantId === currentTenantId) return;
    await update({ tenantId: tenantId });
    router.refresh();
  }

  return (
    <div className="flex min-w-0 shrink-0 items-center justify-end gap-2">
      <p className="hidden max-w-[10rem] truncate text-sm font-medium text-white sm:block" title={user.username}>
        {user.username}
      </p>
      {isMaster && tenants.length > 0 ? (
        <select
          value={currentTenantId}
          onChange={function (e) {
            onSwitch(e.target.value);
          }}
          className="ui-input w-auto min-w-[7rem] max-w-[9rem] sm:max-w-[12rem]"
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
      <button
        type="button"
        onClick={function () {
          signOut({ callbackUrl: "/login" });
        }}
        className="ui-btn px-3"
      >
        Sign out
      </button>
    </div>
  );
}

/** Shared CRM chrome. Accounts / Contacts / Prospects / Activity pages own their bodies. */
export default function CrmChrome() {
  const pathname = usePathname() || "";

  return (
    <header
      className="sticky top-0 z-20 border-b border-m-border bg-m-sidebar/95 backdrop-blur-md"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <div className="flex items-center gap-2 px-3 py-2 sm:px-6">
        <ProductSwitcher variant="inline" className="min-w-0 flex-1" />
        <CrmSessionControls />
      </div>
      <nav
        className="flex min-h-11 items-center gap-1 overflow-x-auto px-3 pb-2 sm:px-6"
        aria-label="CRM"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        {CRM_NAV.map(function (item) {
          const active = crmNavActive(pathname, item.path);
          return (
            <Link
              key={item.id}
              href={item.path}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active ? "bg-m-card text-white" : "text-m-text hover:bg-m-card/50 hover:text-white"
              }`}
            >
              {item.name}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
