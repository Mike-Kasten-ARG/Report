"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CRM_ACTIVITY_TYPES,
  crmActivityComposePlaceholder,
  crmActivityComposeSubmit,
  crmActivityTypeLabel,
  crmLocalIsoDate,
  followUpDateKey,
  formatCrmDay,
  formatCrmStamp,
  latestTouchAt,
  nextOpenFollowUpAt,
  sortFollowUpsNewestFirst,
  type CrmActivityType,
  type CrmFollowUp,
} from "../../lib/crm/activitiesMvpModel";
import { fetchCrmFollowUps, postCrmFollowUp } from "../../lib/crm/activitiesMvpClient";
import { isCapturedActivity } from "../../lib/crm/captureModel";
import CrmActivityTypeChip from "./CrmActivityTypeChip";
import CrmCaptureBanner from "./CrmCaptureBanner";
import CrmEmptyState from "./CrmEmptyState";
import CrmListPending from "./CrmListPending";

/** Account + Opportunity call / email / note log on the CRM #2 activity APIs. */
export default function CrmFollowUpPanel({
  accountCustNum,
  opportunityId,
  entityName,
  compact,
}: {
  accountCustNum: string;
  opportunityId?: string;
  entityName?: string;
  compact?: boolean;
}) {
  const [rows, setRows] = useState<CrmFollowUp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState<CrmActivityType>("note");
  const [followUpAt, setFollowUpAt] = useState("");
  const [busy, setBusy] = useState(false);
  const today = crmLocalIsoDate();

  const load = useCallback(
    function () {
      if (!accountCustNum && !opportunityId) return;
      let cancelled = false;
      setLoading(true);
      setError("");
      fetchCrmFollowUps({
        accountCustNum: accountCustNum,
        opportunityId: opportunityId,
        limit: compact ? 25 : 50,
      }).then(function (data) {
        if (cancelled) return;
        setRows(data.activities);
        setError(data.error || "");
        setLoading(false);
      });
      return function () {
        cancelled = true;
      };
    },
    [accountCustNum, compact, opportunityId]
  );

  useEffect(
    function () {
      return load();
    },
    [load]
  );

  const timeline = useMemo(
    function () {
      return sortFollowUpsNewestFirst(rows);
    },
    [rows]
  );
  const lastTouchAt = latestTouchAt(timeline);
  const nextFollowUp = nextOpenFollowUpAt(timeline, today);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError("");
    const result = await postCrmFollowUp({
      accountCustNum: accountCustNum,
      opportunityId: opportunityId,
      type: type,
      body: body,
      followUpAt: followUpAt,
    });
    setBusy(false);
    if (!result.activity) {
      setError(result.error || "Failed to add activity");
      return;
    }
    setBody("");
    setFollowUpAt("");
    setRows(function (prev) {
      return [result.activity as CrmFollowUp].concat(prev);
    });
  }

  const scopeLabel = opportunityId ? "this opportunity" : entityName ? entityName : "this account";

  return (
    <section className={compact ? "mt-4" : "mt-10"} data-crm-slot="follow-up-activity">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-white">Activity</h2>
          <p className="mt-1 text-sm text-m-text-muted">
            Log a call, email, or note on {scopeLabel}. Captured mail and meetings land here when a mailbox is
            connected.
          </p>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-m-text-muted">
          <p>Last touch {formatCrmStamp(lastTouchAt)}</p>
          {nextFollowUp ? <p className="text-m-accent">Next follow-up {formatCrmDay(nextFollowUp)}</p> : null}
        </div>
      </div>

      <div className="mt-4">
        <CrmCaptureBanner compact />
      </div>

      <form onSubmit={onSubmit} className="ui-card mt-4 space-y-4 p-4 sm:p-5">
        <fieldset>
          <legend className="text-[11px] font-semibold uppercase tracking-[0.16em] text-m-text-muted">Type</legend>
          <div role="radiogroup" aria-label="Activity type" className="mt-2 grid grid-cols-3 gap-2">
            {CRM_ACTIVITY_TYPES.map(function (item) {
              const active = type === item;
              return (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={function () {
                    setType(item);
                  }}
                  className={
                    "inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/50 " +
                    (active
                      ? "border-m-accent bg-m-accent text-m-on-accent"
                      : "border-m-border bg-m-dark/50 text-white hover:border-m-accent/70")
                  }
                >
                  {crmActivityTypeLabel(item)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,14rem)_1fr] sm:items-end">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-m-text-muted">
            Follow-up date
            <input
              type="date"
              value={followUpAt}
              onChange={function (e) {
                setFollowUpAt(e.target.value);
              }}
              className="ui-input mt-1.5"
            />
          </label>
          <p className="hidden text-xs text-m-text-muted sm:block sm:pb-2">
            Optional. Due items land on Today.
          </p>
        </div>

        <label className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-m-text-muted">
          {crmActivityTypeLabel(type)}
          <textarea
            value={body}
            onChange={function (e) {
              setBody(e.target.value);
            }}
            rows={compact ? 3 : 4}
            className="ui-input mt-1.5 min-h-[6.5rem] resize-y"
            placeholder={crmActivityComposePlaceholder(type)}
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-m-text-muted sm:hidden">Optional follow-up date lands on Today.</p>
          <button
            type="submit"
            className="ui-btn-primary w-full min-w-[8.5rem] px-4 sm:ml-auto sm:w-auto"
            disabled={busy || !body.trim()}
          >
            {busy ? "Saving…" : crmActivityComposeSubmit(type)}
          </button>
        </div>
      </form>

      {error ? (
        <p className="mt-3 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? <div className="mt-4"><CrmListPending label="Loading activity" /></div> : null}

      {!loading && !error && timeline.length === 0 ? (
        <div className="mt-4">
          <CrmEmptyState title="No activity yet" body="Log the first call, email, or note. Add a follow-up date when you need it back on Today." />
        </div>
      ) : null}

      {!loading && timeline.length ? (
        <ol className="mt-4 space-y-2">
          {timeline.map(function (row) {
            const due = followUpDateKey(row.followUpAt);
            const overdue = Boolean(due && due < today);
            return (
              <li key={row.id} className="rounded-xl border border-m-border bg-m-card/55 px-4 py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CrmActivityTypeChip type={row.type} />
                    {isCapturedActivity(row) ? (
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">
                        Captured
                      </span>
                    ) : null}
                  </div>
                  <time className="text-xs tabular-nums text-m-text-muted" dateTime={row.createdAt}>
                    {formatCrmStamp(row.createdAt)}
                  </time>
                </div>
                {row.subject && row.subject !== row.body ? (
                  <p className="mt-2 text-sm font-medium text-white">{row.subject}</p>
                ) : null}
                {due ? (
                  <p className={"mt-2 text-xs font-medium " + (overdue ? "text-amber-200" : "text-m-accent")}>
                    {overdue ? "Overdue " : "Follow-up "}
                    {formatCrmDay(due)}
                  </p>
                ) : null}
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-white">{row.body}</p>
                <p className="mt-2 text-xs text-m-text-muted">{row.createdBy || "Unknown"}</p>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
