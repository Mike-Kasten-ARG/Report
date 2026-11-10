"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmTodaySalespersonCard from "../../components/crm/CrmTodaySalespersonCard";
import { CrmTrust } from "../../components/crm/CrmTrust";
import CrmListPending from "../../components/crm/CrmListPending";
import CrmUiError from "../../components/crm/CrmUiError";
import {
  CRM_TODAY_API,
  splitTodayFollowUps,
  todayEmptyCopy,
  todaySummaryCopy,
  type CrmTodayItem,
} from "../../lib/crm/activitiesMvpModel";
import { parseCrmFieldFollowUpKind, type CrmFieldFollowUp } from "../../lib/crm/fieldPath";
import { CRM_ACCOUNTS_HREF, CRM_OPPORTUNITIES_HREF } from "../../lib/crm/nav";
import { demoCacheFlag } from "../../lib/format/dashCache";
import { CRM_TODAY_CACHE_KIND, listCacheSuffix, readListCache, writeListCache } from "../../lib/format/listCache";
import { todaySalespersonLabels, todayWarehouseAccountNumber } from "../../lib/crm/todayPresentation";

type TodayDeskCachePayload = {
  followUps: CrmTodayItem[];
  asOf: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asFieldRow(row: CrmTodayItem): CrmFieldFollowUp {
  const labels = todaySalespersonLabels(row);
  return {
    id: row.id,
    date: row.date,
    followUpAt: row.followUpAt,
    dueAt: row.followUpAt,
    dueStamp: row.followUpAt,
    kind: parseCrmFieldFollowUpKind(row.kind || row.type),
    title: labels.title,
    body: row.body,
    completed: false,
    accountId: row.accountId || row.nteCustomerId || "",
    accountCustNum:
      todayWarehouseAccountNumber(row.accountCustNum) ||
      todayWarehouseAccountNumber(row.accountId) ||
      todayWarehouseAccountNumber(row.nteCustomerId),
    accountName: labels.customer,
    opportunityId: row.opportunityId,
    opportunityName: labels.opportunity,
    stage: row.stage || "",
    nextAction: labels.reason,
    contactId: row.contactId || row.contact_id || "",
    contactName: labels.contact,
    phone: labels.phone,
    href: row.href,
    activityId: row.activityId || "",
  };
}

function TodayGroup({
  title,
  items,
  overdue,
  onChanged,
}: {
  title: string;
  items: CrmTodayItem[];
  overdue?: boolean;
  onChanged?: () => void;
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
      <ol className="mt-3 space-y-3">
        {items.map(function (row) {
          return <CrmTodaySalespersonCard key={row.id} row={asFieldRow(row)} overdue={overdue} onChanged={onChanged} />;
        })}
      </ol>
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

  const load = useCallback(function () {
    setError("");
    const demoOn = demoCacheFlag();
    const suffix = listCacheSuffix(["desk"]);
    setRefreshing(true);
    fetch(CRM_TODAY_API, { cache: "no-store" })
      .then(function (res) {
        return res.json().then(function (body) {
          return { ok: res.ok, body: asRecord(body) || {} };
        });
      })
      .then(function (data) {
        const list = Array.isArray(data.body.followUps) ? (data.body.followUps as CrmTodayItem[]) : [];
        setRows(list);
        setAsOf(String(data.body.asOf || ""));
        setError(data.ok ? "" : String(data.body.error || "Failed to load follow-ups"));
        setLoading(false);
        setRefreshing(false);
        setFetchedAt(new Date().toISOString());
        if (data.ok) setFromCache(false);
        if (data.ok) {
          writeListCache(CRM_TODAY_CACHE_KIND, suffix, { followUps: list, asOf: String(data.body.asOf || "") }, demoOn);
        }
      })
      .catch(function () {
        setError("Failed to load follow-ups");
        setLoading(false);
        setRefreshing(false);
      });
  }, []);

  useEffect(
    function () {
      const demoOn = demoCacheFlag();
      const suffix = listCacheSuffix(["desk"]);
      const cached = readListCache<TodayDeskCachePayload>(CRM_TODAY_CACHE_KIND, suffix, demoOn);
      if (cached && cached.data && Array.isArray(cached.data.followUps) && cached.data.followUps.length) {
        setRows(cached.data.followUps);
        setAsOf(cached.data.asOf || "");
        setCachedAt(cached.cachedAt);
        setFromCache(true);
        setLoading(false);
      }
      load();
    },
    [load]
  );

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
      {error && !rows.length ? <CrmUiError error={error} /> : null}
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
      <TodayGroup title="Overdue" items={buckets.overdue} overdue onChanged={load} />
      <TodayGroup title="Due today" items={buckets.dueToday} onChanged={load} />
    </div>
  );
}
