"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmNearMeControl from "../../components/crm/CrmNearMeControl";
import CrmTodayLogSlot from "../../components/crm/CrmTodayLogSlot";
import CrmTodaySalespersonCard from "../../components/crm/CrmTodaySalespersonCard";
import { CrmTrust } from "../../components/crm/CrmTrust";
import CrmListPending from "../../components/crm/CrmListPending";
import CrmUiError from "../../components/crm/CrmUiError";
import { fetchCrmAccounts } from "../../lib/crm/accountsClient";
import {
  applyNearMeDistances,
  fieldEmptyCopy,
  formatFieldDateLabel,
  formatFieldMiles,
  sortFieldFollowUps,
  type CrmFieldFollowUp,
} from "../../lib/crm/fieldPath";
import { fetchFieldFollowUps } from "../../lib/crm/fieldPathClient";
import { CRM_ACCOUNTS_HREF, CRM_OPPORTUNITIES_HREF } from "../../lib/crm/nav";
import { demoCacheFlag } from "../../lib/format/dashCache";
import { CRM_TODAY_CACHE_KIND, listCacheSuffix, readListCache, writeListCache } from "../../lib/format/listCache";
import { useNearMe } from "../../lib/crm/useNearMe";
import { followUpWithSalespersonLabels } from "../../lib/crm/todayPresentation";

type TodayCachePayload = {
  followUps: CrmFieldFollowUp[];
  source: string;
};

type FilterId = "all" | "calls" | "opps";

type CrmFieldClientProps = {
  initialDate: string;
  /** WD hook from ?log=1 — stamp on today-quick-log-fab; WD opens the log sheet. */
  openLog?: boolean;
  /** WD hook from ?account= */
  initialAccountId?: string;
  /** WD hook from ?opp= */
  initialOpportunityId?: string;
};

/** Integrator Today list. WD owns data-crm-slot="today-quick-log" and data-crm-slot="today-stage". */
export default function CrmFieldClient({
  initialDate,
  openLog,
  initialAccountId,
  initialOpportunityId,
}: CrmFieldClientProps) {
  const nearMe = useNearMe();
  const [date] = useState(initialDate);
  const [rows, setRows] = useState<CrmFieldFollowUp[]>([]);
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<FilterId>("all");

  const load = useCallback(
    function () {
      let cancelled = false;
      setError("");
      const demoOn = demoCacheFlag();
      const suffix = listCacheSuffix([date]);
      const cached = readListCache<TodayCachePayload>(CRM_TODAY_CACHE_KIND, suffix, demoOn);
      if (cached && cached.data && Array.isArray(cached.data.followUps) && cached.data.followUps.length) {
        setRows(cached.data.followUps);
        setSource(cached.data.source || "");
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
      fetchFieldFollowUps(date)
        .then(function (data) {
          if (cancelled) return;
          setRows(data.followUps);
          setSource(data.source);
          setError(data.error || "");
          setLoading(false);
          setRefreshing(false);
          setFetchedAt(new Date().toISOString());
          if (!data.error) setFromCache(false);
          if (!data.error && data.followUps.length) {
            writeListCache(CRM_TODAY_CACHE_KIND, suffix, { followUps: data.followUps, source: data.source }, demoOn);
          }
        })
        .catch(function () {
          if (cancelled) return;
          setError("Failed to load today’s list");
          setLoading(false);
          setRefreshing(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [date]
  );

  useEffect(
    function () {
      return load();
    },
    [load]
  );

  useEffect(
    function () {
      if (nearMe.status !== "ready" || !nearMe.origin) return;
      let cancelled = false;
      fetchCrmAccounts({ lite: true, origin: nearMe.origin }).then(function (data) {
        if (cancelled) return;
        const distances: Record<string, number> = {};
        const names: Record<string, { accountName: string; phone: string }> = {};
        for (let i = 0; i < data.accounts.length; i++) {
          const account = data.accounts[i];
          if (account.distanceMiles != null && Number.isFinite(account.distanceMiles)) {
            distances[account.nteCustomerId] = account.distanceMiles;
          }
          names[account.nteCustomerId] = { accountName: account.name, phone: account.phone };
          if (account.informCustomerId) names[account.informCustomerId] = names[account.nteCustomerId];
          if (account.accountNumber) names[account.accountNumber] = names[account.nteCustomerId];
        }
        setRows(function (prev) {
          const withMiles = applyNearMeDistances(prev, distances);
          return withMiles.map(function (row) {
            const hit = names[row.accountId];
            if (!hit) return row;
            return followUpWithSalespersonLabels(row, {
              accountName: row.accountName || hit.accountName,
              phone: row.phone || hit.phone,
            });
          });
        });
      });
      return function () {
        cancelled = true;
      };
    },
    [nearMe.origin, nearMe.status]
  );

  const visible = useMemo(
    function () {
      const filtered = rows.filter(function (row) {
        if (filter === "calls") return row.kind === "call";
        if (filter === "opps") return !!row.opportunityId;
        return true;
      });
      return sortFieldFollowUps(filtered, nearMe.status === "ready");
    },
    [filter, nearMe.status, rows]
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-m-text-muted">
          {formatFieldDateLabel(date)} · {visible.length}
          {visible.length === 1 ? " stop" : " stops"}
          {nearMe.status === "ready" ? " · closest first" : ""}
        </p>
        <CrmNearMeControl status={nearMe.status} message={nearMe.message} onNearMe={nearMe.request} onClear={nearMe.clear} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {(
          [
            { id: "all", name: "All" },
            { id: "calls", name: "Calls" },
            { id: "opps", name: "Opps" },
          ] as { id: FilterId; name: string }[]
        ).map(function (item) {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={function () {
                setFilter(item.id);
              }}
              className={`inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium ${
                active ? "bg-m-card text-white" : "text-m-text hover:bg-m-card/50 hover:text-white"
              }`}
            >
              {item.name}
            </button>
          );
        })}
      </div>

      {source === "fallback" && !error ? (
        <p className="mt-3 text-xs text-m-text-muted">
          Using today’s open opportunities and logged calls until the sales follow-up feed is live.
        </p>
      ) : null}

      <div className="mt-4">
        <CrmTrust
          asOf={date || fetchedAt || cachedAt}
          cachedAt={cachedAt}
          fetchedAt={fetchedAt}
          fromCache={fromCache}
          loading={loading && !rows.length}
          refreshing={refreshing}
          extra="Today’s field list from the CRM book"
        />
      </div>

      {loading && !rows.length ? (
        <div className="mt-6">
          <CrmListPending label="Reading the books…" />
        </div>
      ) : error && !rows.length ? (
        <div className="mt-6">
          <CrmUiError title="Today" error={error} />
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-6">
          <CrmEmptyState
            title={fieldEmptyCopy().title}
            body={fieldEmptyCopy().body}
            action={
              <>
                <Link href={CRM_ACCOUNTS_HREF} className="ui-btn-primary px-4">
                  Accounts
                </Link>
                <Link href={CRM_OPPORTUNITIES_HREF} className="ui-btn px-4">
                  Opportunities
                </Link>
              </>
            }
          />
        </div>
      ) : (
        <ol className="mt-5 space-y-3">
          {visible.map(function (row) {
            const logType = row.kind === "email" || row.kind === "note" ? row.kind : "call";
            return (
              <CrmTodaySalespersonCard
                key={row.id}
                row={row}
                date={date}
                logType={logType}
                showPrep
                showStage
                kindExtra={nearMe.status === "ready" ? formatFieldMiles(row.distanceMiles) : ""}
                onChanged={load}
              />
            );
          })}
        </ol>
      )}

      <div
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom,0px))] right-4 z-30"
        data-crm-slot="today-quick-log-fab"
        data-crm-log-open={openLog ? "1" : ""}
        data-account-id={initialAccountId || ""}
        data-opportunity-id={initialOpportunityId || ""}
      >
        <CrmTodayLogSlot
          variant="fab"
          autoOpen={openLog}
          accountId={initialAccountId}
          opportunityId={initialOpportunityId}
          followUpAt={date}
          type="call"
          onLogged={load}
        />
      </div>
    </div>
  );
}
