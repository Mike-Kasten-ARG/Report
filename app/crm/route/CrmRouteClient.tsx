"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import CrmCallButton from "../../components/crm/CrmCallButton";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmListPending from "../../components/crm/CrmListPending";
import CrmNearMeControl from "../../components/crm/CrmNearMeControl";
import CrmTodaySalespersonCard from "../../components/crm/CrmTodaySalespersonCard";
import { CrmTrust } from "../../components/crm/CrmTrust";
import CrmVisitOutcomeSlot from "../../components/crm/CrmVisitOutcomeSlot";
import CrmVoiceNoteSlot from "../../components/crm/CrmVoiceNoteSlot";
import CrmUiError from "../../components/crm/CrmUiError";
import type { CrmAccount } from "../../lib/crm/accountsModel";
import { fetchCrmAccounts } from "../../lib/crm/accountsClient";
import {
  applyNearMeDistances,
  formatFieldDateLabel,
  type CrmFieldFollowUp,
} from "../../lib/crm/fieldPath";
import { fetchFieldFollowUps } from "../../lib/crm/fieldPathClient";
import {
  composeRouteStops,
  routeEmptyCopy,
  routeStopKindLabel,
  type CrmRouteStop,
} from "../../lib/crm/fieldSales";
import { flushFieldSalesQueue } from "../../lib/crm/fieldSalesClient";
import { CRM_ACCOUNTS_HREF, CRM_TODAY_HREF } from "../../lib/crm/nav";
import { followUpWithSalespersonLabels } from "../../lib/crm/todayPresentation";
import { useNearMe } from "../../lib/crm/useNearMe";
import { demoCacheFlag } from "../../lib/format/dashCache";
import { CRM_TODAY_CACHE_KIND, listCacheSuffix, readListCache, writeListCache } from "../../lib/format/listCache";

type RouteCachePayload = {
  followUps: CrmFieldFollowUp[];
  source: string;
};

function NearbyStopCard({ stop, onChanged }: { stop: CrmRouteStop; onChanged?: () => void }) {
  return (
    <li className="ui-card px-4 py-3.5" data-account-id={stop.accountId} data-route-source="nearby">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-m-accent">
            Stop {stop.stopNumber} · {routeStopKindLabel(stop)}
          </p>
          <p className="mt-1 text-base font-semibold text-white">{stop.accountName || "Account"}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <CrmCallButton phone={stop.phone} />
        <CrmVoiceNoteSlot
          accountId={stop.accountId}
          accountName={stop.accountName}
          onLogged={onChanged}
        />
        <CrmVisitOutcomeSlot
          accountId={stop.accountId}
          accountName={stop.accountName}
          onLogged={onChanged}
        />
        <Link href={stop.href} className="ui-btn inline-flex min-h-11 items-center justify-center px-3 text-sm">
          Open
        </Link>
      </div>
    </li>
  );
}

export default function CrmRouteClient({ initialDate }: { initialDate: string }) {
  const nearMe = useNearMe();
  const [date] = useState(initialDate);
  const [rows, setRows] = useState<CrmFieldFollowUp[]>([]);
  const [nearby, setNearby] = useState<CrmAccount[]>([]);
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    function () {
      let cancelled = false;
      setError("");
      const demoOn = demoCacheFlag();
      const suffix = listCacheSuffix(["route", date]);
      const cached = readListCache<RouteCachePayload>(CRM_TODAY_CACHE_KIND, suffix, demoOn);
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
      void flushFieldSalesQueue();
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
          setError("Failed to load the route");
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
      if (nearMe.status !== "ready" || !nearMe.origin) {
        setNearby([]);
        return;
      }
      let cancelled = false;
      fetchCrmAccounts({ lite: true, origin: nearMe.origin }).then(function (data) {
        if (cancelled) return;
        setNearby(data.accounts);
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

  const stops = useMemo(
    function () {
      return composeRouteStops({
        followUps: rows,
        nearbyAccounts: nearMe.status === "ready" ? nearby : [],
        nearMe: nearMe.status === "ready",
      });
    },
    [nearMe.status, nearby, rows]
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-m-text-muted">
          {formatFieldDateLabel(date)} · {stops.length}
          {stops.length === 1 ? " stop" : " stops"}
          {nearMe.status === "ready" ? " · closest first" : ""}
        </p>
        <CrmNearMeControl status={nearMe.status} message={nearMe.message} onNearMe={nearMe.request} onClear={nearMe.clear} />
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
          extra="Route from the signed-in CRM book"
        />
      </div>

      {loading && !rows.length && !stops.length ? (
        <div className="mt-6">
          <CrmListPending label="Reading the books…" />
        </div>
      ) : error && !rows.length ? (
        <div className="mt-6">
          <CrmUiError title="Route" error={error} />
        </div>
      ) : stops.length === 0 ? (
        <div className="mt-6">
          <CrmEmptyState
            title={routeEmptyCopy().title}
            body={routeEmptyCopy().body}
            action={
              <>
                <Link href={CRM_TODAY_HREF} className="ui-btn-primary px-4">
                  Today
                </Link>
                <Link href={CRM_ACCOUNTS_HREF} className="ui-btn px-4">
                  Accounts
                </Link>
              </>
            }
          />
        </div>
      ) : (
        <ol className="mt-5 space-y-3">
          {stops.map(function (stop) {
            if (stop.followUp) {
              const logType = stop.followUp.kind === "email" || stop.followUp.kind === "note" ? stop.followUp.kind : "call";
              return (
                <CrmTodaySalespersonCard
                  key={stop.id}
                  row={stop.followUp}
                  date={date}
                  logType={logType}
                  showPrep
                  showStage
                  kindExtra={"Stop " + stop.stopNumber + (nearMe.status === "ready" && stop.distanceMiles != null ? " · " + routeStopKindLabel(stop) : "")}
                  onChanged={load}
                />
              );
            }
            return <NearbyStopCard key={stop.id} stop={stop} onChanged={load} />;
          })}
        </ol>
      )}
    </div>
  );
}
