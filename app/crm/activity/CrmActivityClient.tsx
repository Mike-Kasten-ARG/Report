"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import { CrmTrust } from "../../components/crm/CrmTrust";
import CrmListPending from "../../components/crm/CrmListPending";
import CrmUiError from "../../components/crm/CrmUiError";
import { crmDisplayLabel } from "../../lib/crm/userFacing";
import { crmActivityNoteTypeLabel, type CrmActivityNote, type CrmLastTouch } from "../../lib/crm/activityModel";
import { fetchCrmActivity } from "../../lib/crm/activityClient";
import { activityEmptyCopy } from "../../lib/crm/chromeLoad";
import { CRM_ACCOUNTS_HREF, CRM_CONTACTS_HREF } from "../../lib/crm/nav";
import { LocalTimestamp } from "../../components/LocalTimestamp";
import { displayCompanyName, displayPersonName, displayText } from "../../lib/format/quality";
import { demoCacheFlag } from "../../lib/format/dashCache";
import { CRM_ACTIVITY_CACHE_KIND, listCacheSuffix, readListCache, writeListCache } from "../../lib/format/listCache";

type ActivityCachePayload = {
  notes: CrmActivityNote[];
  lastTouches: CrmLastTouch[];
};

function firstParam(value?: string | string[]): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw || "").trim();
}

function fmtStamp(value: string) {
  return <LocalTimestamp value={value} />;
}

export default function CrmActivityClient({
  initialEntityType,
  initialEntityId,
  initialNteCustomerId,
}: {
  initialEntityType?: string;
  initialEntityId?: string;
  initialNteCustomerId?: string;
}) {
  const [entityType, setEntityType] = useState(firstParam(initialEntityType));
  const [notes, setNotes] = useState<CrmActivityNote[]>([]);
  const [lastTouches, setLastTouches] = useState<CrmLastTouch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const filters = useMemo(
    function () {
      return {
        entityType: entityType,
        entityId: firstParam(initialEntityId),
        nteCustomerId: firstParam(initialNteCustomerId),
        limit: 100,
      };
    },
    [entityType, initialEntityId, initialNteCustomerId]
  );

  useEffect(
    function () {
      let cancelled = false;
      setError("");
      const demoOn = demoCacheFlag();
      const suffix = listCacheSuffix([filters.entityType, filters.entityId, filters.nteCustomerId]);
      const cached = readListCache<ActivityCachePayload>(CRM_ACTIVITY_CACHE_KIND, suffix, demoOn);
      if (cached && cached.data && Array.isArray(cached.data.notes) && cached.data.notes.length) {
        setNotes(cached.data.notes);
        setLastTouches(cached.data.lastTouches || []);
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
      fetchCrmActivity(filters)
        .then(function (data) {
          if (cancelled) return;
          setNotes(data.notes);
          setLastTouches(data.lastTouches);
          setError(data.error || "");
          setLoading(false);
          setRefreshing(false);
          setFetchedAt(new Date().toISOString());
          if (!data.error) setFromCache(false);
          if (!data.error && data.notes.length) {
            writeListCache(
              CRM_ACTIVITY_CACHE_KIND,
              suffix,
              { notes: data.notes, lastTouches: data.lastTouches },
              demoOn
            );
          }
        })
        .catch(function () {
          if (cancelled) return;
          setError("Failed to load activity");
          setLoading(false);
          setRefreshing(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [filters]
  );

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {[
          { id: "", name: "All" },
          { id: "account", name: "Accounts" },
          { id: "contact", name: "Contacts" },
        ].map(function (item) {
          const active = entityType === item.id;
          return (
            <button
              key={item.id || "all"}
              type="button"
              onClick={function () {
                setEntityType(item.id);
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

      <div className="mt-4">
        <CrmTrust
          asOf={fetchedAt || cachedAt}
          cachedAt={cachedAt}
          fetchedAt={fetchedAt}
          fromCache={fromCache}
          loading={loading && !notes.length && !lastTouches.length}
          refreshing={refreshing}
          extra="Notes and last-touch from the CRM book"
        />
      </div>

      {loading && !notes.length && !lastTouches.length ? (
        <div className="mt-6">
          <CrmListPending label="Reading the books…" />
        </div>
      ) : error && !notes.length && !lastTouches.length ? (
        <div className="mt-6">
          <CrmUiError title="Activity" error={error} />
        </div>
      ) : notes.length === 0 && lastTouches.length === 0 ? (
        <div className="mt-6">
          <CrmEmptyState
            title={activityEmptyCopy().title}
            body={activityEmptyCopy().body}
            action={
              <>
                <Link href={CRM_ACCOUNTS_HREF} className="ui-btn-primary px-4">
                  Accounts
                </Link>
                <Link href={CRM_CONTACTS_HREF} className="ui-btn px-4">
                  Contacts
                </Link>
              </>
            }
          />
        </div>
      ) : (
        <>
          <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-m-text-muted">Recently touched</h2>
          {lastTouches.length === 0 ? (
            <p className="mt-3 text-sm text-m-text-muted">No last-touch dates yet. Add a note on an account or contact.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wide text-m-text-muted">
                    <th className="px-3 py-2">Entity</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Last touch</th>
                  </tr>
                </thead>
                <tbody>
                  {lastTouches.map(function (row) {
                    return (
                      <tr key={row.entityType + ":" + row.entityId} className="border-t border-m-border">
                        <td className="px-3 py-2">
                          <Link href={row.href} className="font-medium text-white hover:text-m-accent hover:underline">
                            {crmDisplayLabel(displayCompanyName(row.entityName, { empty: "" }), "", row.entityType === "contact" ? "Contact" : "Account")}
                          </Link>
                        </td>
                        <td className="px-3 py-2 capitalize text-m-text-muted">{row.entityType}</td>
                        <td className="px-3 py-2 text-m-text-muted">{fmtStamp(row.lastTouchAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-m-text-muted">Notes</h2>
          {notes.length === 0 ? (
            <p className="mt-3 text-sm text-m-text-muted">No notes yet.</p>
          ) : (
            <ol className="mt-3 space-y-3">
              {notes.map(function (row) {
                return (
                  <li key={row.id} className="ui-card px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link href={row.href} className="text-sm font-medium text-white hover:text-m-accent hover:underline">
                        {crmDisplayLabel(displayCompanyName(row.entityName, { empty: "" }), "", row.entityType === "contact" ? "Contact" : "Account")}
                      </Link>
                      <p className="text-xs text-m-text-muted">{fmtStamp(row.createdAt)}</p>
                    </div>
                    <p className="mt-1 text-xs uppercase tracking-wide text-m-accent">
                      {crmActivityNoteTypeLabel(row.noteType)} · {row.entityType}
                    </p>
                    {row.subject && row.subject !== row.body ? (
                      <p className="mt-2 text-sm font-medium text-white">{displayText(row.subject)}</p>
                    ) : null}
                    <p className="mt-2 whitespace-pre-wrap text-sm text-m-text">{displayText(row.body)}</p>
                    <p className="mt-2 text-xs text-m-text-muted">{displayPersonName(row.createdBy)}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
