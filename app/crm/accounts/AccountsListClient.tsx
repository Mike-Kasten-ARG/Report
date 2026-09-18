"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmListPending from "../../components/crm/CrmListPending";
import CrmNearMeControl from "../../components/crm/CrmNearMeControl";
import { UiError } from "../../components/UiStates";
import type { CrmAccount } from "../../lib/crm/accountsModel";
import { fetchCrmAccounts } from "../../lib/crm/accountsClient";
import { accountsEmptyCopy } from "../../lib/crm/chromeLoad";
import { CRM_ACCOUNTS_HREF } from "../../lib/crm/accountsRoutes";
import { useNearMe } from "../../lib/crm/useNearMe";
import AccountsTable from "./AccountsTable";

export default function AccountsListClient({ q }: { q: string }) {
  const [accounts, setAccounts] = useState<CrmAccount[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<"name" | "near">("name");
  const nearMe = useNearMe();

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setError("");
      const origin = nearMe.status === "ready" && nearMe.origin ? nearMe.origin : null;
      fetchCrmAccounts({ q: q, lite: true, origin: origin })
        .then(function (lite) {
          if (cancelled) return;
          setAccounts(lite.accounts);
          setTruncated(lite.truncated);
          setSort(lite.sort);
          setError(lite.error);
          setLoading(false);
          if (!lite.truncated || lite.error) return;
          return fetchCrmAccounts({ q: q, lite: false, origin: origin }).then(function (full) {
            if (cancelled || full.error) return;
            setAccounts(full.accounts);
            setTruncated(full.truncated);
            setSort(full.sort);
          });
        })
        .catch(function () {
          if (cancelled) return;
          setError("Failed to load CRM accounts");
          setLoading(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [q, nearMe.status === "ready" ? (nearMe.origin && nearMe.origin.lat) || 0 : 0, nearMe.status === "ready" ? (nearMe.origin && nearMe.origin.lng) || 0 : 0]
  );

  const empty = accountsEmptyCopy(q);
  const nearMeControl = (
    <CrmNearMeControl
      status={nearMe.status}
      message={nearMe.message}
      onNearMe={nearMe.request}
      onClear={nearMe.clear}
    />
  );

  if (loading && !accounts.length) {
    return (
      <div className="mt-6 space-y-4">
        {nearMeControl}
        <CrmListPending label="Loading accounts" />
      </div>
    );
  }

  if (error && !accounts.length) {
    return (
      <div className="mt-6 space-y-4">
        {nearMeControl}
        <UiError error={error} />
      </div>
    );
  }

  return (
    <div className="ui-card mt-6 overflow-hidden" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-m-border px-4 py-3">
        <p className="text-sm text-m-text-muted">
          {accounts.length} {accounts.length === 1 ? "account" : "accounts"}
          {q ? " matching “" + q + "”" : ""}
          {sort === "near" ? " · closest first" : ""}
          {truncated ? " · more loading" : ""}
        </p>
        {nearMeControl}
      </div>
      {accounts.length ? (
        <AccountsTable accounts={accounts} showDistance={sort === "near"} />
      ) : (
        <CrmEmptyState
          title={empty.title}
          body={empty.body}
          action={
            q ? (
              <Link href={CRM_ACCOUNTS_HREF} className="ui-btn px-4">
                Clear search
              </Link>
            ) : null
          }
        />
      )}
    </div>
  );
}
