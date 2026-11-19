"use client";

import Link from "next/link";
import { formatDate } from "../../lib/format/display";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  COLLECTIONS_ASSIGNMENTS_API,
  COLLECTIONS_COLLECTORS_API,
  collectionsTaskListHref,
  displayCollectorOwner,
  formatRecoveryPct,
  humanCollectorError,
  type CollectorActivity,
  type CollectorBrokenPromise,
  type CollectorChoice,
  type CollectorDesk,
} from "../../lib/collections/assignment";
import { compactCount, compactMoney } from "../OpenOrderControls";
import Customer360Link from "../Customer360Link";
import KPICard from "../KPICard";
import { UiEmpty } from "../UiStates";
import CollectorAssignField from "./CollectorAssignField";
import type { CollectionTask } from "../../lib/collections/tasks";
import { apiUiErrorText } from "../../lib/http/publicErrorMessage";

type CollectorsResponse = {
  owner?: string;
  roster?: CollectorChoice[];
  collectors?: CollectorDesk[];
  unassigned?: CollectorDesk;
  totals?: CollectorDesk;
  queue?: CollectionTask[];
  brokenPromises?: CollectorBrokenPromise[];
  activity?: CollectorActivity[];
  error?: string;
};

function activityKindLabel(kind: CollectorActivity["kind"]) {
  if (kind === "assignment") return "Assignment";
  if (kind === "note") return "Note";
  if (kind === "letter") return "Letter";
  return "Promise";
}

function formatWhen(value: string) {
  return formatDate(value);
}

export default function CollectorsDesk() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const owner = searchParams.get("owner") || "";
  const [data, setData] = useState<CollectorsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [assignCustomer, setAssignCustomer] = useState("");
  const [assignOwner, setAssignOwner] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);

  const suffix = useMemo(
    function () {
      return owner ? "?owner=" + encodeURIComponent(owner) : "";
    },
    [owner]
  );

  const load = useCallback(
    function () {
      setLoading(true);
      setError(null);
      fetch(COLLECTIONS_COLLECTORS_API + suffix, { cache: "no-store" })
        .then(function (res) {
          return res.json().then(
            function (body) {
              return { ok: res.ok, status: res.status, body: body as CollectorsResponse };
            },
            function () {
              return {
                ok: res.ok,
                status: res.status,
                body: { error: "Failed to load collectors" } as CollectorsResponse,
              };
            }
          );
        })
        .then(function (res) {
          if (!res.ok || res.body?.error) {
            setError(apiUiErrorText(humanCollectorError(res.body?.error || "Failed to load collectors"), res.status));
            setData(res.body || null);
          } else {
            setData(res.body);
          }
          setLoading(false);
        })
        .catch(function (err) {
          setError(apiUiErrorText(humanCollectorError(err instanceof Error ? err.message : "Failed to load collectors"), 0));
          setLoading(false);
        });
    },
    [suffix]
  );

  useEffect(
    function () {
      load();
    },
    [load]
  );

  function setOwnerFilter(next: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (!next || next === "all") params.delete("owner");
    else params.set("owner", next);
    const qs = params.toString();
    router.replace(qs ? pathname + "?" + qs : pathname);
  }

  async function saveOwner(customerKey: string, nextOwner: string | null, customerName?: string) {
    const res = await fetch(COLLECTIONS_ASSIGNMENTS_API, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        customerKey: customerKey,
        customerName: customerName || customerKey,
        owner: nextOwner || "",
      }),
    });
    const body = await res.json().catch(function () {
      return { error: "Could not assign collector" };
    });
    if (!res.ok || body.error) {
      setError(apiUiErrorText(humanCollectorError(body.error || "Could not assign collector"), res.status));
      return;
    }
    load();
  }

  const roster = Array.isArray(data?.roster) ? data.roster : [];
  const collectors = Array.isArray(data?.collectors) ? data.collectors : [];
  const unassigned = data?.unassigned;
  const totals = data?.totals;
  const queue = Array.isArray(data?.queue) ? data.queue : [];
  const broken = Array.isArray(data?.brokenPromises) ? data.brokenPromises : [];
  const activity = Array.isArray(data?.activity) ? data.activity : [];
  const selected =
    (owner &&
      (collectors.find(function (row) {
        return row.ownerKey === owner;
      }) ||
        (owner === "unassigned" ? unassigned : null))) ||
    totals;
  const selectedLabel = owner ? displayCollectorOwner(owner) : "All collectors";

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Collectors</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Assign customers to a collector, then work that person&apos;s queue, overdue follow-ups, broken
          promises, activity, and recovery. Promise-to-pay status is read from the existing promise desk — this
          page does not change a promise.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KPICard
          title="Assigned customers"
          value={compactCount(
            owner
              ? selected && selected.customers
                ? selected.customers
                : 0
              : Math.max(0, (totals ? totals.customers : 0) - (unassigned ? unassigned.customers : 0))
          )}
          subtitle={owner ? "Customers on this queue" : "Customers with a collector"}
        />
        <KPICard title="Balance" value={compactMoney(selected && selected.balance ? selected.balance : 0)} subtitle={selectedLabel} />
        <KPICard
          title="Overdue follow-ups"
          value={compactCount(selected && selected.overdueFollowUps ? selected.overdueFollowUps : 0)}
          subtitle="Follow-up date before today"
        />
        <KPICard
          title="Broken promises"
          value={compactCount(selected && selected.brokenPromises ? selected.brokenPromises : 0)}
          subtitle="From the promise desk remaining $"
        />
        <KPICard
          title="Recovery"
          value={formatRecoveryPct(selected?.recoveryRate)}
          subtitle="Kept $ ÷ (kept $ + broken remaining $)"
        />
      </div>

      <form
        className="mb-6 flex flex-wrap items-end gap-3"
        onSubmit={function (event) {
          event.preventDefault();
          if (!assignCustomer.trim()) return;
          setAssignBusy(true);
          saveOwner(assignCustomer.trim(), assignOwner || null, assignCustomer.trim()).finally(function () {
            setAssignBusy(false);
            setAssignCustomer("");
          });
        }}
      >
        <label className="flex min-w-[10rem] flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Customer #
          <input
            className="ui-input"
            value={assignCustomer}
            onChange={function (event) {
              setAssignCustomer(event.target.value);
            }}
            placeholder="Assign a customer"
          />
        </label>
        <label className="flex min-w-[10rem] flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Collector
          <select
            className="min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text"
            value={assignOwner}
            onChange={function (event) {
              setAssignOwner(event.target.value);
            }}
          >
            <option value="">Unassigned</option>
            {roster.map(function (row) {
              return (
                <option key={row.owner} value={row.owner}>
                  {row.owner}
                </option>
              );
            })}
          </select>
        </label>
        <button type="submit" className="ui-btn-primary" disabled={assignBusy || !assignCustomer.trim()}>
          {assignBusy ? "Saving…" : "Assign"}
        </button>
        <label className="flex min-w-[10rem] flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Queue
          <select
            className="min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text"
            value={owner || "all"}
            onChange={function (event) {
              setOwnerFilter(event.target.value);
            }}
          >
            <option value="all">All collectors</option>
            <option value="unassigned">Unassigned</option>
            {roster.map(function (row) {
              return (
                <option key={row.owner} value={row.owner.toLowerCase()}>
                  {row.owner}
                </option>
              );
            })}
          </select>
        </label>
      </form>

      {error ? (
        <div className="ui-error mb-4" role="alert">
          <p className="text-sm text-red-200/90">{error}</p>
        </div>
      ) : null}
      {loading ? <p className="mb-3 text-xs text-m-text-muted">Refreshing…</p> : null}

      <section className="mb-8" aria-label="Balance by collector">
        <h2 className="mb-3 text-sm font-semibold text-white">Balance by collector</h2>
        {!collectors.length && !unassigned?.customers ? (
          <UiEmpty>No collector assignments yet. Assign a customer above or from the Task List.</UiEmpty>
        ) : (
          <div className="ui-card overflow-hidden">
            <div className="overflow-x-auto table-scroll">
              <table className="w-full min-w-[52rem] text-sm">
                <thead>
                  <tr className="border-b border-m-border bg-m-card">
                    <th className="px-4 py-3 text-left text-m-text-muted">Collector</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Customers</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Balance</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Overdue follow-ups</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Broken promises</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Open exceptions</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Recovery</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Queue</th>
                  </tr>
                </thead>
                <tbody>
                  {collectors.concat(unassigned ? [unassigned] : []).map(function (row) {
                    return (
                      <tr key={row.ownerKey} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                        <td className="px-4 py-3 text-white">
                          <Link href={row.deskHref} className="hover:text-m-accent">
                            {row.owner}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-white/90">{compactCount(row.customers)}</td>
                        <td className="px-4 py-3 text-white/90">{compactMoney(row.balance)}</td>
                        <td className="px-4 py-3 text-white/90">{compactCount(row.overdueFollowUps)}</td>
                        <td className="px-4 py-3 text-white/90">{compactCount(row.brokenPromises)}</td>
                        <td className="px-4 py-3 text-white/90">{compactCount(row.openExceptions)}</td>
                        <td className="px-4 py-3 text-white/90">{formatRecoveryPct(row.recoveryRate)}</td>
                        <td className="px-4 py-3">
                          <Link href={row.queueHref} className="text-sm text-m-accent hover:underline">
                            Open queue
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className="mb-8" aria-label="Individual collector queue">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">
            {owner ? displayCollectorOwner(owner) + " queue" : "Queue preview"}
          </h2>
          <Link
            href={collectionsTaskListHref({ owner: owner || null })}
            className="text-sm text-m-accent hover:underline"
          >
            Open Task List
          </Link>
        </div>
        {!queue.length ? (
          <UiEmpty>No customers in this collector queue yet.</UiEmpty>
        ) : (
          <div className="ui-card overflow-hidden">
            <div className="overflow-x-auto table-scroll">
              <table className="w-full min-w-[48rem] text-sm">
                <thead>
                  <tr className="border-b border-m-border bg-m-card">
                    <th className="px-4 py-3 text-left text-m-text-muted">Customer</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Balance</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Follow-up</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Collector</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map(function (task) {
                    return (
                      <tr key={task.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                        <td className="px-4 py-3 text-white">
                          <Customer360Link customerKey={task.customerKey}>{task.customerName}</Customer360Link>
                          <span className="block text-xs text-m-text-muted">{task.customerKey}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-white/90">{compactMoney(task.balance)}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-white/90">{task.followUpAt || "—"}</td>
                        <td className="px-4 py-3">
                          <CollectorAssignField
                            customerKey={task.customerKey}
                            customerName={task.customerName}
                            owner={task.owner}
                            collectors={roster}
                            onSave={function (customerKey, next) {
                              return saveOwner(customerKey, next, task.customerName);
                            }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <div className="mb-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section aria-label="Broken promises">
          <h2 className="mb-3 text-sm font-semibold text-white">Broken promises</h2>
          {!broken.length ? (
            <UiEmpty>No broken promises on this queue.</UiEmpty>
          ) : (
            <div className="ui-card overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-m-border bg-m-card">
                    <th className="px-4 py-3 text-left text-m-text-muted">Customer</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Amount</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Promise date</th>
                    <th className="px-4 py-3 text-left text-m-text-muted">Collector</th>
                  </tr>
                </thead>
                <tbody>
                  {broken.map(function (row, index) {
                    return (
                      <tr key={row.customerKey + row.followUpAt + index} className="border-b border-m-border/50">
                        <td className="px-4 py-3 text-white">
                          <Customer360Link customerKey={row.customerKey}>{row.customerName}</Customer360Link>
                        </td>
                        <td className="px-4 py-3 text-white/90">{compactMoney(row.amount)}</td>
                        <td className="px-4 py-3 text-white/90">{row.followUpAt || "—"}</td>
                        <td className="px-4 py-3 text-white/90">{displayCollectorOwner(row.owner)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-label="Collector activity">
          <h2 className="mb-3 text-sm font-semibold text-white">Activity</h2>
          {!activity.length ? (
            <UiEmpty>No recent assignment, note, letter, or promise activity.</UiEmpty>
          ) : (
            <ul className="ui-card divide-y divide-m-border/60">
              {activity.map(function (row, index) {
                return (
                  <li key={row.at + row.kind + row.customerKey + index} className="px-4 py-3">
                    <p className="text-sm text-white">{row.summary}</p>
                    <p className="mt-1 text-xs text-m-text-muted">
                      {activityKindLabel(row.kind)}
                      {row.customerName ? " · " + row.customerName : ""}
                      {row.owner ? " · " + row.owner : ""}
                      {" · "}
                      {formatWhen(row.at)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <p className="text-xs text-m-text-muted">
        Individual queues also live on{" "}
        <Link href={collectionsTaskListHref({ owner: owner || null })} className="text-m-accent hover:underline">
          Task List
        </Link>
        . Recovery reads kept $ and broken remaining $ from the promise desk.
      </p>
    </div>
  );
}
