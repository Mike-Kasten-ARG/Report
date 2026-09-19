"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import CrmActivityTypeChip from "../../components/crm/CrmActivityTypeChip";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import { CrmTrust } from "../../components/crm/CrmTrust";
import CrmListPending from "../../components/crm/CrmListPending";
import { UiError } from "../../components/UiStates";
import {
  CRM_TODAY_API,
  formatCrmDay,
  splitTodayFollowUps,
  todayEmptyCopy,
  todayItemEntityKind,
  todayItemTitle,
  todaySummaryCopy,
  type CrmTodayItem,
} from "../../lib/crm/activitiesMvpModel";
import { CRM_ACCOUNTS_HREF, CRM_OPPORTUNITIES_HREF } from "../../lib/crm/nav";
import { demoCacheFlag } from "../../lib/format/dashCache";
import { displayText } from "../../lib/format/quality";
import { CRM_TODAY_CACHE_KIND, listCacheSuffix, readListCache, writeListCache } from "../../lib/format/listCache";

type TodayDeskCachePayload = {
  followUps: CrmTodayItem[];
  asOf: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function TodayGroup({
  title,
  items,
  overdue,
}: {
  title: string;
  items: CrmTodayItem[];
  overdue?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section className="mt-6 first:mt-0">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-m-text-muted">{title}</h2>
        <p className={"text-xs tabular-nums " + (overdue ? "text-amber-200" : "text-m-text-muted")}>
          {items.length}
        </p>
      </div>
      <ul className="mt-3 space-y-2">
        {items.map(function (row) {
          const entity = todayItemEntityKind(row);
          return (
            <li key={row.id}>
              <Link
                href={row.href}
                className="block rounded-xl border border-m-border bg-m-card/55 px-4 py-3.5 transition-colors hover:border-m-accent/60 hover:bg-m-card focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/50"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <CrmActivityTypeChip type={row.type} label={row.label} />
                    <span className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
                      {entity === "opportunity" ? "Opportunity" : "Account"}
                    </span>
                  </div>
                  <p className={"text-xs font-medium tabular-nums " + (overdue ? "text-amber-200" : "text-white")}>
                    {formatCrmDay(row.followUpAt)}
                  </p>
                </div>
                <p className="mt-2 text-sm font-medium text-white">{displayText(todayItemTitle(row))}</p>
                {row.body ? (
                  <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-m-text-muted">{displayText(row.body)}</p>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function CrmTodayClient() {
  const [rows, setRows] = useState<CrmTodayItem[]>([]);
  const [asOf, setAsOf] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(function () {
    let cancelled = false;
    setError("");
    const demoOn = demoCacheFlag();
    const suffix = listCacheSuffix(["desk"]);
    const cached = readListCache<TodayDeskCachePayload>(CRM_TODAY_CACHE_KIND, suffix, demoOn);
    if (cached && cached.data && Array.isArray(cached.data.followUps) && cached.data.followUps.length) {
      setRows(cached.data.followUps);
      setAsOf(cached.data.asOf || "");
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
    fetch(CRM_TODAY_API, { cache: "no-store" })
      .then(function (res) {
        return res.json().then(function (body) {
          return { ok: res.ok, body: asRecord(body) || {} };
        });
      })
      .then(function (data) {
        if (cancelled) return;
        const list = Array.isArray(data.body.followUps) ? (data.body.followUps as CrmTodayItem[]) : [];
        setRows(list);
        setAsOf(String(data.body.asOf || ""));
        setError(data.ok ? "" : String(data.body.error || "Failed to load follow-ups"));
        setLoading(false);
        setRefreshing(false);
        setFetchedAt(new Date().toISOString());
        if (data.ok) setFromCache(false);
        if (data.ok && list.length) {
          writeListCache(CRM_TODAY_CACHE_KIND, suffix, { followUps: list, asOf: String(data.body.asOf || "") }, demoOn);
        }
      })
      .catch(function () {
        if (cancelled) return;
        setError("Failed to load follow-ups");
        setLoading(false);
        setRefreshing(false);
      });
    return function () {
      cancelled = true;
    };
  }, []);

  const buckets = useMemo(
    function () {
      return splitTodayFollowUps(rows, asOf);
    },
    [asOf, rows]
  );
  const empty = todayEmptyCopy();
  const summary = todaySummaryCopy({
    asOf: asOf,
    overdue: buckets.overdue.length,
    dueToday: buckets.dueToday.length,
  });

  return (
    <div>
      <CrmTrust
        asOf={asOf || fetchedAt || cachedAt}
        cachedAt={cachedAt}
        fetchedAt={fetchedAt}
        fromCache={fromCache}
        loading={loading && !rows.length}
        refreshing={refreshing}
        extra="Today’s follow-ups from the CRM book"
      />
      {error && !rows.length ? <UiError error={error} /> : null}
      {loading && !rows.length ? <CrmListPending label="Reading the books…" /> : null}
      {!loading && !error && !rows.length ? (
      <CrmEmptyState
        title={empty.title}
        body={empty.body}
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
      ) : null}
      {summary && rows.length ? <p className="mb-4 text-sm text-m-text-muted">{summary}</p> : null}
      <TodayGroup title="Overdue" items={buckets.overdue} overdue />
      <TodayGroup title="Due today" items={buckets.dueToday} />
    </div>
  );
}
