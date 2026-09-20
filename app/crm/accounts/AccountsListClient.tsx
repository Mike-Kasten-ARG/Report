"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmListPending from "../../components/crm/CrmListPending";
import CrmNearMeControl from "../../components/crm/CrmNearMeControl";
import { CrmTrust } from "../../components/crm/CrmTrust";
import CrmUiError from "../../components/crm/CrmUiError";
import type { CrmAccount } from "../../lib/crm/accountsModel";
import { fetchCrmAccounts } from "../../lib/crm/accountsClient";
import { accountsEmptyCopy } from "../../lib/crm/chromeLoad";
import { CRM_ACCOUNTS_HREF } from "../../lib/crm/accountsRoutes";
import { demoCacheFlag } from "../../lib/format/dashCache";
import { CRM_ACCOUNTS_CACHE_KIND, listCacheSuffix, readListCache, writeListCache } from "../../lib/format/listCache";
import { useNearMe } from "../../lib/crm/useNearMe";
import AccountsTable from "./AccountsTable";

type AccountsCachePayload = {
  accounts: CrmAccount[];
  truncated: boolean;
  sort: "name" | "near";
};

export default function AccountsListClient({ q, owner }: { q: string; owner?: string }) {
  const [accounts, setAccounts] = useState<CrmAccount[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<"name" | "near">("name");
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const nearMe = useNearMe();

  useEffect(
    function () {
      let cancelled = false;
      setError("");
      const origin = nearMe.status === "ready" && nearMe.origin ? nearMe.origin : null;
      const demoOn = demoCacheFlag();
      const suffix = listCacheSuffix([q, owner, origin && origin.lat, origin && origin.lng]);
      const cached = readListCache<AccountsCachePayload>(CRM_ACCOUNTS_CACHE_KIND, suffix, demoOn);
      if (cached && cached.data && Array.isArray(cached.data.accounts) && cached.data.accounts.length) {
        setAccounts(cached.data.accounts);
        setTruncated(!!cached.data.truncated);
        setSort(cached.data.sort === "near" ? "near" : "name");
        setCachedAt(cached.cachedAt);
        setFromCache(true);
        setLoading(false);
        setRefreshing(true);
      } else {
        setFromCache(false);
        setCachedAt(null);
        setLoading(true);
        setRefreshing(true);
      }
      fetchCrmAccounts({ q: q, owner: owner, lite: true, origin: origin })
        .then(function (lite) {
          if (cancelled) return;
          setAccounts(lite.accounts);
          setTruncated(lite.truncated);
          setSort(lite.sort);
          setError(lite.error);
          setLoading(false);
          setRefreshing(false);
          setFetchedAt(new Date().toISOString());
          if (!lite.error) setFromCache(false);
          if (!lite.error && lite.accounts.length) {
            writeListCache(CRM_ACCOUNTS_CACHE_KIND, suffix, {
              accounts: lite.accounts,
              truncated: lite.truncated,
              sort: lite.sort,
            }, demoOn);
          }
          if (!lite.truncated || lite.error) return;
          return fetchCrmAccounts({ q: q, owner: owner, lite: false, origin: origin }).then(function (full) {
            if (cancelled || full.error) return;
            setAccounts(full.accounts);
            setTruncated(full.truncated);
            setSort(full.sort);
            writeListCache(CRM_ACCOUNTS_CACHE_KIND, suffix, {
              accounts: full.accounts,
              truncated: full.truncated,
              sort: full.sort,
            }, demoOn);
          });
        })
        .catch(function () {
          if (cancelled) return;
          setError("Failed to load CRM accounts");
          setLoading(false);
          setRefreshing(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [q, owner, nearMe.status === "ready" ? (nearMe.origin && nearMe.origin.lat) || 0 : 0, nearMe.status === "ready" ? (nearMe.origin && nearMe.origin.lng) || 0 : 0]
  );

  const empty = accountsEmptyCopy(q, { owner: owner });
  const nearMeControl = (
    <CrmNearMeControl
      status={nearMe.status}
      message={nearMe.message}
      onNearMe={nearMe.request}
      onClear={nearMe.clear}
    />
  );

  return (
    <div className="mt-6 space-y-4">
      <CrmTrust
        asOf={fetchedAt || cachedAt}
        cachedAt={cachedAt}
        fetchedAt={fetchedAt}
        fromCache={fromCache}
        loading={loading && !accounts.length}
        refreshing={refreshing}
        extra="Accounts from the CRM book"
      />
      {nearMeControl}
      {error && !accounts.length ? <CrmUiError error={error} /> : null}
      {loading && !accounts.length ? <CrmListPending label="Reading the books…" /> : null}
      {accounts.length || (!loading && !error) ? (
    <div className="ui-card overflow-hidden" aria-busy={loading || refreshing}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-m-border px-4 py-3">
        <p className="text-sm text-m-text-muted">
          {accounts.length} {accounts.length === 1 ? "account" : "accounts"}
          {q ? " matching “" + q + "”" : ""}
          {sort === "near" ? " · closest first" : ""}
          {truncated ? " · more loading" : ""}
        </p>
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
      ) : null}
    </div>
  );
}
