"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import AskMikeAdminLoading from "./AskMikeAdminLoading";
import AskMikeAdminPageHeader from "./AskMikeAdminPageHeader";
import McubedArBankTab from "./McubedArBankTab";
import McubedArInvoicesTab from "./McubedArInvoicesTab";
import McubedArPayablesTab from "./McubedArPayablesTab";
import McubedArTemplatesTab from "./McubedArTemplatesTab";
import { loadArTenants } from "../../lib/mcubedAr/client";
import { MCUBED_AR_HREF, isMcubedArTab, type McubedArTab } from "../../lib/mcubedAr/routes";
import type { ArTenantRow } from "../../lib/mcubedAr/types";

const TABS: { id: McubedArTab; name: string }[] = [
  { id: "bank", name: "Bank" },
  { id: "payables", name: "Payables" },
  { id: "invoices", name: "Invoices" },
  { id: "templates", name: "Templates" },
];

export default function McubedArWorkspace() {
  const router = useRouter();
  const pathname = usePathname() || MCUBED_AR_HREF;
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: McubedArTab = isMcubedArTab(tabParam) ? tabParam : "bank";
  const [tenants, setTenants] = useState<ArTenantRow[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(
    function () {
      let cancelled = false;
      loadArTenants()
        .then(function (data) {
          if (cancelled) return;
          setTenants(data.rows || []);
        })
        .catch(function () {
          if (cancelled) return;
          setTenants([]);
        })
        .finally(function () {
          if (!cancelled) setReady(true);
        });
      return function () {
        cancelled = true;
      };
    },
    []
  );

  function hrefFor(id: McubedArTab): string {
    if (id === "bank") return pathname;
    return pathname + "?tab=" + encodeURIComponent(id);
  }

  return (
    <div>
      <AskMikeAdminPageHeader title="Accounts Receivable">
        Internal M Cubed bank, payables, invoices, and billing templates. Master only — Demo Mode is blocked.
      </AskMikeAdminPageHeader>

      <nav
        className="mt-6 flex min-h-11 items-center gap-1 overflow-x-auto border-b border-m-border pb-3"
        aria-label="Accounts Receivable tabs"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        {TABS.map(function (item) {
          const active = tab === item.id;
          return (
            <Link
              key={item.id}
              href={hrefFor(item.id)}
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={
                "inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors " +
                (active ? "bg-m-card text-m-text" : "text-m-text hover:bg-m-card/50 hover:text-m-text")
              }
              onClick={function (e) {
                e.preventDefault();
                router.replace(hrefFor(item.id), { scroll: false });
              }}
            >
              {item.name}
            </Link>
          );
        })}
      </nav>

      <div className="mt-6">
        {!ready ? <AskMikeAdminLoading label="Loading accounts receivable" /> : null}
        {ready && tab === "bank" ? <McubedArBankTab /> : null}
        {ready && tab === "payables" ? <McubedArPayablesTab /> : null}
        {ready && tab === "invoices" ? <McubedArInvoicesTab tenants={tenants} /> : null}
        {ready && tab === "templates" ? <McubedArTemplatesTab tenants={tenants} /> : null}
      </div>
    </div>
  );
}
