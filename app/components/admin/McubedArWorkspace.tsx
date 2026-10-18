"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import AskMikeAdminErrorState from "./AskMikeAdminErrorState";
import AskMikeAdminLoading from "./AskMikeAdminLoading";
import AskMikeAdminPageHeader from "./AskMikeAdminPageHeader";
import McubedArBankTab from "./McubedArBankTab";
import McubedArInvoicesTab from "./McubedArInvoicesTab";
import McubedArPayablesTab from "./McubedArPayablesTab";
import McubedArTemplatesTab from "./McubedArTemplatesTab";
import { formatArHttpError, getMcubedArClientMode, loadArTenants, probeMcubedArApi } from "../../lib/mcubedAr/client";
import { MCUBED_AR_HREF, isMcubedArTab, type McubedArTab } from "../../lib/mcubedAr/routes";
import type { ArTenantOption } from "../../lib/mcubedAr/types";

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
  const [tenants, setTenants] = useState<ArTenantOption[]>([]);
  const [mode, setMode] = useState<"unknown" | "live" | "stub">("unknown");
  const [error, setError] = useState("");
  const [errorTitle, setErrorTitle] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(
    function () {
      let cancelled = false;
      probeMcubedArApi()
        .then(function (next) {
          if (cancelled) return;
          setMode(next);
          return loadArTenants().catch(function () {
            return { rows: [] as ArTenantOption[] };
          });
        })
        .then(function (data) {
          if (cancelled || !data) return;
          setTenants(data.rows || []);
        })
        .catch(function (err: unknown) {
          if (cancelled) return;
          const formatted = formatArHttpError(err, "Failed to load Accounts Receivable");
          setErrorTitle(formatted.title);
          setError(formatted.message);
        })
        .finally(function () {
          if (!cancelled) {
            setMode(getMcubedArClientMode());
            setReady(true);
          }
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

      {mode === "stub" ? (
        <div className="mt-4 rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-amber-100" role="status">
          AR APIs from PR A are not deployed yet, so this page is using in-browser sample data. Writes stay in this
          browser session. Remove the UI stub after rebasing onto PR A. PDF / send / run endpoints are owned by PR B.
        </div>
      ) : null}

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
                (active ? "bg-m-card text-white" : "text-m-text hover:bg-m-card/50 hover:text-white")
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
        {error ? <AskMikeAdminErrorState title={errorTitle || undefined} error={error} /> : null}
        {!ready && !error ? <AskMikeAdminLoading label="Loading accounts receivable" /> : null}
        {ready && !error && tab === "bank" ? <McubedArBankTab /> : null}
        {ready && !error && tab === "payables" ? <McubedArPayablesTab /> : null}
        {ready && !error && tab === "invoices" ? <McubedArInvoicesTab tenants={tenants} /> : null}
        {ready && !error && tab === "templates" ? <McubedArTemplatesTab tenants={tenants} /> : null}
      </div>
    </div>
  );
}
