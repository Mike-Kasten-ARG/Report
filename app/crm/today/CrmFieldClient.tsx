"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmFieldLogSheet, { type FieldLogPreset } from "../../components/crm/CrmFieldLogSheet";
import CrmFieldStagePad from "../../components/crm/CrmFieldStagePad";
import CrmNearMeControl from "../../components/crm/CrmNearMeControl";
import { UiError, UiLoading } from "../../components/UiStates";
import { fetchCrmAccounts } from "../../lib/crm/accountsClient";
import type { CrmActivityNoteType } from "../../lib/crm/activityModel";
import {
  applyNearMeDistances,
  crmFieldFollowUpKindLabel,
  fieldEmptyCopy,
  formatFieldDateLabel,
  formatFieldMiles,
  sortFieldFollowUps,
  type CrmFieldFollowUp,
} from "../../lib/crm/fieldPath";
import { fetchFieldFollowUps, patchFieldActivity } from "../../lib/crm/fieldPathClient";
import { CRM_ACCOUNTS_HREF, CRM_OPPORTUNITIES_HREF } from "../../lib/crm/nav";
import { useNearMe } from "../../lib/crm/useNearMe";

type FilterId = "all" | "calls" | "opps";

function telHref(phone: string): string {
  const raw = String(phone || "").replace(/[^\d+]/g, "");
  return raw ? "tel:" + raw : "";
}

export default function CrmFieldClient({
  initialDate,
  openLog,
  initialAccountId,
  initialOpportunityId,
}: {
  initialDate: string;
  openLog?: boolean;
  initialAccountId?: string;
  initialOpportunityId?: string;
}) {
  const nearMe = useNearMe();
  const [date] = useState(initialDate);
  const [rows, setRows] = useState<CrmFieldFollowUp[]>([]);
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [openId, setOpenId] = useState("");
  const [logOpen, setLogOpen] = useState(!!openLog);
  const [preset, setPreset] = useState<FieldLogPreset>({
    accountId: initialAccountId,
    opportunityId: initialOpportunityId,
    type: "call",
  });

  const load = useCallback(
    function () {
      let cancelled = false;
      setLoading(true);
      setError("");
      fetchFieldFollowUps(date).then(function (data) {
        if (cancelled) return;
        setRows(data.followUps);
        setSource(data.source);
        setError(data.error || "");
        setLoading(false);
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
        for (let i = 0; i < data.accounts.length; i++) {
          const account = data.accounts[i];
          if (account.distanceMiles == null || !Number.isFinite(account.distanceMiles)) continue;
          distances[account.nteCustomerId] = account.distanceMiles;
        }
        setRows(function (prev) {
          return applyNearMeDistances(prev, distances);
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

  function openLogFor(row?: CrmFieldFollowUp, type?: CrmActivityNoteType) {
    setPreset({
      accountId: row && row.accountId,
      accountName: row && (row.accountName || row.title),
      opportunityId: row && row.opportunityId,
      opportunityName: row && row.opportunityName,
      type: type || (row && row.kind === "email" ? "email" : "call"),
    });
    setLogOpen(true);
  }

  async function completeRow(row: CrmFieldFollowUp) {
    if (!row.activityId) {
      setRows(function (prev) {
        return prev.map(function (item) {
          return item.id === row.id ? { ...item, completed: true } : item;
        });
      });
      return;
    }
    const result = await patchFieldActivity(row.activityId, { completed: true });
    if (result.error && result.source === "coder4") {
      setError(result.error);
      return;
    }
    setRows(function (prev) {
      return prev.map(function (item) {
        return item.id === row.id ? { ...item, completed: true } : item;
      });
    });
  }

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

      {loading ? (
        <div className="mt-6">
          <UiLoading label="Loading today’s list" />
        </div>
      ) : error ? (
        <div className="mt-6">
          <UiError title="Field" error={error} />
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-6">
          <CrmEmptyState
            title={fieldEmptyCopy().title}
            body={fieldEmptyCopy().body}
            action={
              <>
                <button
                  type="button"
                  className="ui-btn-primary px-4"
                  onClick={function () {
                    openLogFor(undefined, "call");
                  }}
                >
                  Log a call
                </button>
                <Link href={CRM_ACCOUNTS_HREF} className="ui-btn px-4">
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
            const expanded = openId === row.id;
            const callHref = telHref(row.phone);
            return (
              <li key={row.id} className={"ui-card px-4 py-3 " + (row.completed ? "opacity-60" : "")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-m-accent">
                      {crmFieldFollowUpKindLabel(row.kind)}
                      {row.stage ? " · " + row.stage : ""}
                      {nearMe.status === "ready" ? " · " + formatFieldMiles(row.distanceMiles) : ""}
                    </p>
                    <Link href={row.href} className="mt-1 block text-base font-semibold text-white hover:text-m-accent">
                      {row.title}
                    </Link>
                    {row.accountName && row.accountName !== row.title ? (
                      <p className="mt-0.5 text-sm text-m-text-muted">{row.accountName}</p>
                    ) : null}
                    {row.nextAction || row.body ? (
                      <p className="mt-2 line-clamp-2 text-sm text-m-text">{row.nextAction || row.body}</p>
                    ) : null}
                  </div>
                  {row.completed ? <p className="text-xs text-m-text-muted">Done</p> : null}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {callHref ? (
                    <a href={callHref} className="ui-btn-primary inline-flex min-h-11 items-center justify-center px-3 text-sm">
                      Call
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="ui-btn-primary min-h-11 px-3 text-sm"
                      onClick={function () {
                        openLogFor(row, "call");
                      }}
                    >
                      Log call
                    </button>
                  )}
                  <button
                    type="button"
                    className="ui-btn min-h-11 px-3 text-sm"
                    onClick={function () {
                      openLogFor(row, "note");
                    }}
                  >
                    Note
                  </button>
                  {row.opportunityId ? (
                    <button
                      type="button"
                      className="ui-btn min-h-11 px-3 text-sm"
                      onClick={function () {
                        setOpenId(expanded ? "" : row.id);
                      }}
                    >
                      Stage
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ui-btn min-h-11 px-3 text-sm"
                      disabled={row.completed}
                      onClick={function () {
                        completeRow(row);
                      }}
                    >
                      Done
                    </button>
                  )}
                  <Link href={row.href} className="ui-btn inline-flex min-h-11 items-center justify-center px-3 text-sm">
                    Open
                  </Link>
                </div>
                {expanded && row.opportunityId ? (
                  <CrmFieldStagePad
                    opportunityId={row.opportunityId}
                    stage={row.stage}
                    nextAction={row.nextAction}
                    onSaved={function (next) {
                      setRows(function (prev) {
                        return prev.map(function (item) {
                          return item.id === row.id ? { ...item, stage: next.stage, nextAction: next.nextAction } : item;
                        });
                      });
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      <button
        type="button"
        onClick={function () {
          openLogFor(undefined, "call");
        }}
        className="fixed bottom-4 right-4 z-30 inline-flex min-h-12 items-center rounded-full bg-m-accent px-5 text-sm font-semibold text-m-on-accent shadow-[0_8px_24px_rgba(56,189,248,0.35)]"
        style={{ bottom: "max(1rem, calc(env(safe-area-inset-bottom, 0px) + 0.75rem))" }}
      >
        Log
      </button>

      <CrmFieldLogSheet
        open={logOpen}
        preset={preset}
        onClose={function () {
          setLogOpen(false);
        }}
        onLogged={function () {
          setLogOpen(false);
          load();
        }}
      />
    </div>
  );
}
