"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmListPending from "../../components/crm/CrmListPending";
import { UiError } from "../../components/UiStates";
import type { CrmAccount } from "../../lib/crm/accountsModel";
import { fetchCrmAccounts } from "../../lib/crm/accountsClient";
import { accountsEmptyCopy } from "../../lib/crm/chromeLoad";
import { CRM_ACCOUNTS_HREF } from "../../lib/crm/accountsRoutes";
import AccountsTable from "./AccountsTable";

export default function AccountsListClient({ q }: { q: string }) {
  const [accounts, setAccounts] = useState<CrmAccount[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setError("");
      setAccounts([]);
      fetchCrmAccounts({ q: q, lite: true })
        .then(function (lite) {
          if (cancelled) return;
          setAccounts(lite.accounts);
          setTruncated(lite.truncated);
          setError(lite.error);
          setLoading(false);
          if (!lite.truncated || lite.error) return;
          return fetchCrmAccounts({ q: q, lite: false }).then(function (full) {
            if (cancelled || full.error) return;
            setAccounts(full.accounts);
            setTruncated(full.truncated);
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
    [q]
  );

  if (loading && !accounts.length) {
    return (
      <div className="mt-6">
        <CrmListPending label="Loading accounts" />
      </div>
    );
  }

  if (error && !accounts.length) {
    return (
      <div className="mt-6">
        <UiError error={error} />
      </div>
    );
  }

  const empty = accountsEmptyCopy(q);

  return (
    <div className="ui-card mt-6 overflow-hidden" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-m-border px-4 py-3">
        <p className="text-sm text-m-text-muted">
          {accounts.length} {accounts.length === 1 ? "account" : "accounts"}
          {q ? " matching “" + q + "”" : ""}
          {truncated ? " · more loading" : ""}
        </p>
      </div>
      {accounts.length ? (
        <AccountsTable accounts={accounts} />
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
