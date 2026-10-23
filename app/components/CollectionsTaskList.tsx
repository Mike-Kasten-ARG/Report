"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import CollectionsCreateTaskForm from "./CollectionsCreateTaskForm";
import CollectionsFollowUpDateField from "./CollectionsFollowUpDateField";
import CollectionsTaskCalendar from "./CollectionsTaskCalendar";
import Customer360Link from "./Customer360Link";
import KPICard from "./KPICard";
import { FilterSelect, compactCount, compactMoney } from "./OpenOrderControls";
import { UiEmpty } from "./UiStates";
import { formatDate } from "../lib/format/display";
import {
  localIsoDate,
  normalizeFollowUpAt,
  scheduledFollowUpCount,
} from "../lib/collections/followUp";
import {
  AGING_BUCKETS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  priorityLabel,
  statusLabel,
  taskListAgingBanner,
  type CollectionTask,
  type CollectionTaskSummary,
} from "../lib/collections/tasks";
import {
  COLLECTIONS_ASSIGNMENTS_API,
  displayCollectorOwner,
  humanCollectorError,
  type CollectorChoice,
} from "../lib/collections/assignment";
import CollectorAssignField from "./collections/CollectorAssignField";

type TaskListResponse = {
  tasks?: CollectionTask[];
  summary?: CollectionTaskSummary;
  source?: "ar-aging" | "follow-up" | "empty";
  note?: string;
  agingUnavailable?: boolean;
  error?: string;
  exclusion?: {
    reason?: string;
    label?: string;
    customerCount?: number;
    invoiceCount?: number;
    balance?: number;
  };
  population?: { invoiceCount?: number; customerCount?: number; balance?: number };
};

function fmtDate(value: string | null) {
  return formatDate(value);
}

function PriorityBadge({ priority }: { priority: CollectionTask["priority"] }) {
  const tone =
    priority === "high"
      ? "border-red-400/40 bg-red-950/40 text-red-200"
      : priority === "medium"
        ? "border-amber-400/40 bg-amber-950/30 text-amber-100"
        : "border-m-border bg-m-dark text-m-text-muted";
  return (
    <span className={`inline-flex min-h-7 items-center rounded-full border px-2 text-xs font-medium ${tone}`}>
      {priorityLabel(priority)}
    </span>
  );
}

export default function CollectionsTaskList() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = searchParams.get("q") || "";
  const aging = searchParams.get("aging") || "all";
  const priority = searchParams.get("priority") || "all";
  const status = searchParams.get("status") || "all";
  const owner = searchParams.get("owner") || "all";
  const view = searchParams.get("view") === "calendar" ? "calendar" : "list";
  const calendarView = searchParams.get("cal") === "week" ? "week" : "month";
  const selectedDay = normalizeFollowUpAt(searchParams.get("day")) || localIsoDate();
  const [draftQ, setDraftQ] = useState(q);
  const [data, setData] = useState<TaskListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(true);
  const [collectors, setCollectors] = useState<CollectorChoice[]>([]);

  useEffect(() => {
    setDraftQ(q);
  }, [q]);

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") params.delete(key);
      else params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  const suffix = useMemo(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (aging && aging !== "all") params.set("aging", aging);
    if (priority && priority !== "all") params.set("priority", priority);
    if (status && status !== "all") params.set("status", status);
    if (owner && owner !== "all") params.set("owner", owner);
    const qs = params.toString();
    return qs ? "?" + qs : "";
  }, [q, aging, priority, status, owner]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch("/api/collections/tasks" + suffix)
      .then(function (r) {
        return r.json().then(function (body) {
          return { ok: r.ok, body: body as TaskListResponse };
        });
      })
      .then(function (res) {
        if (cancelled) return;
        if (!res.ok || res.body?.error) {
          setError(String(res.body?.error || "Failed to load collections tasks"));
          setData(res.body || null);
        } else {
          setData(res.body);
        }
        setLoading(false);
      })
      .catch(function (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load collections tasks");
        setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, [suffix]);

  useEffect(function () {
    let cancelled = false;
    fetch(COLLECTIONS_ASSIGNMENTS_API, { cache: "no-store" })
      .then(function (res) {
        return res.json().then(function (body) {
          return { ok: res.ok, body: body as { roster?: CollectorChoice[] } };
        });
      })
      .then(function (res) {
        if (cancelled || !res.ok || !Array.isArray(res.body?.roster)) return;
        setCollectors(res.body.roster);
      })
      .catch(function () {
        return null;
      });
    return function () {
      cancelled = true;
    };
  }, []);

  const saveOwner = useCallback(function (customerKey: string, nextOwner: string | null, customerName?: string) {
    setData(function (prev) {
      if (!prev || !Array.isArray(prev.tasks)) return prev;
      return {
        ...prev,
        tasks: prev.tasks.map(function (task) {
          if (task.customerKey !== customerKey) return task;
          return { ...task, owner: nextOwner };
        }),
      };
    });
    return fetch("/api/collections/tasks", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskId: "cust:" + customerKey, owner: nextOwner || "", customerName: customerName }),
    })
      .then(function (r) {
        return r.json().then(function (body) {
          return { ok: r.ok, body: body as { owner?: string | null; error?: string } };
        });
      })
      .then(function (res) {
        if (!res.ok || res.body?.error) {
          setError(humanCollectorError(res.body?.error || "Failed to assign collector"));
          return;
        }
        const saved = res.body.owner || null;
        setData(function (prev) {
          if (!prev || !Array.isArray(prev.tasks)) return prev;
          return {
            ...prev,
            tasks: prev.tasks.map(function (task) {
              if (task.customerKey !== customerKey) return task;
              return { ...task, owner: saved };
            }),
          };
        });
      })
      .catch(function (err) {
        setError(humanCollectorError(err instanceof Error ? err.message : "Failed to assign collector"));
      });
  }, []);

  const saveFollowUp = useCallback(function (taskId: string, followUpAt: string | null) {
    const next = normalizeFollowUpAt(followUpAt);
    setSavingId(taskId);
    setData(function (prev) {
      if (!prev || !Array.isArray(prev.tasks)) return prev;
      return {
        ...prev,
        tasks: prev.tasks.map(function (task) {
          if (task.id !== taskId) return task;
          return { ...task, followUpAt: next };
        }),
      };
    });
    fetch("/api/collections/tasks", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskId: taskId, followUpAt: next }),
    })
      .then(function (r) {
        return r.json().then(function (body) {
          return { ok: r.ok, body: body as { followUpAt?: string | null; error?: string } };
        });
      })
      .then(function (res) {
        if (!res.ok || res.body?.error) {
          setError(String(res.body?.error || "Failed to save follow-up date"));
          return;
        }
        const saved = normalizeFollowUpAt(res.body.followUpAt);
        setData(function (prev) {
          if (!prev || !Array.isArray(prev.tasks)) return prev;
          return {
            ...prev,
            tasks: prev.tasks.map(function (task) {
              if (task.id !== taskId) return task;
              return { ...task, followUpAt: saved };
            }),
          };
        });
      })
      .catch(function (err) {
        setError(err instanceof Error ? err.message : "Failed to save follow-up date");
      })
      .finally(function () {
        setSavingId(null);
      });
  }, []);

  const tasks = Array.isArray(data?.tasks) ? data.tasks : [];
  const summary = data?.summary || { openCount: 0, highPriority: 0, overdueBalance: 0, overdueInvoices: 0 };
  const note = data?.note || "";
  const followUps = scheduledFollowUpCount(tasks);
  const hasAgingTasks = tasks.some(function (task) {
    return task.source === "ar-aging";
  });
  const agingBanner = taskListAgingBanner({
    loading: loading,
    agingUnavailable: !!data?.agingUnavailable,
    source: data?.source,
    populationInvoiceCount: data?.population?.invoiceCount,
    hasAgingTasks: hasAgingTasks,
  });
  const agingUnavailable = agingBanner !== "none";
  const exclusion = data?.exclusion;

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Collections Task List</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Follow-up queue from the same eligible open AR book as Aging Dashboard and Letters. Assign a
          collector, then set a follow-up date to place the customer on the calendar. Promise-to-pay dates
          use that same date. If aging is empty, create a follow-up task with a customer and date.
        </p>
        <button
          type="button"
          className="ui-btn-primary mt-4"
          aria-expanded={showCreate}
          onClick={function () {
            setShowCreate(function (open) {
              return !open;
            });
          }}
        >
          {showCreate ? "Hide create task" : "Create a task"}
        </button>
      </div>

      {showCreate ? (
        <div className="mb-6">
          <CollectionsCreateTaskForm
            customers={
              tasks.length
                ? tasks.map(function (task) {
                    return { id: task.customerKey, name: task.customerName };
                  })
                : undefined
            }
            onCreated={function (task) {
              setData(function (prev) {
                const prevTasks = prev && Array.isArray(prev.tasks) ? prev.tasks : [];
                const nextTasks = [task].concat(
                  prevTasks.filter(function (row) {
                    return row.id !== task.id;
                  })
                );
                return {
                  ...(prev || {}),
                  tasks: nextTasks,
                  source: prev && prev.source === "ar-aging" ? "ar-aging" : "follow-up",
                };
              });
              setError(null);
            }}
          />
        </div>
      ) : null}

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KPICard title="Open tasks" value={compactCount(summary.openCount)} subtitle="Customers in the queue" />
        <KPICard title="High priority" value={compactCount(summary.highPriority)} subtitle="91+ days or 91–150 / 150+" />
        <KPICard title="Overdue balance" value={compactMoney(summary.overdueBalance)} subtitle="Past-due open AR" />
        <KPICard title="Past-due invoices" value={compactCount(summary.overdueInvoices)} subtitle="Invoices past due date" />
        <KPICard title="Follow-ups" value={compactCount(followUps)} subtitle="Tasks with a follow-up date" />
      </div>

      <form
        className="mb-6 flex flex-wrap items-end gap-3"
        onSubmit={function (event) {
          event.preventDefault();
          setParam("q", draftQ.trim());
        }}
      >
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Customer
          <input
            value={draftQ}
            onChange={function (event) {
              setDraftQ(event.target.value);
            }}
            className="ui-input"
            placeholder="Search customer, salesman, or branch"
          />
        </label>
        <FilterSelect
          title="Aging"
          value={aging}
          options={AGING_BUCKETS.slice()}
          allLabel="All buckets"
          onChange={function (value) {
            setParam("aging", value);
          }}
        />
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Priority
          <select
            value={priority}
            onChange={function (event) {
              setParam("priority", event.target.value);
            }}
            className="min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25"
          >
            <option value="all">All priorities</option>
            {TASK_PRIORITIES.map(function (id) {
              return (
                <option key={id} value={id}>
                  {priorityLabel(id)}
                </option>
              );
            })}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Status
          <select
            value={status}
            onChange={function (event) {
              setParam("status", event.target.value);
            }}
            className="min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25"
          >
            <option value="all">All statuses</option>
            {TASK_STATUSES.map(function (id) {
              return (
                <option key={id} value={id}>
                  {statusLabel(id)}
                </option>
              );
            })}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Collector
          <select
            value={owner}
            onChange={function (event) {
              setParam("owner", event.target.value);
            }}
            className="min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25"
          >
            <option value="all">All collectors</option>
            <option value="unassigned">Unassigned</option>
            {collectors.map(function (row) {
              return (
                <option key={row.owner} value={row.owner.toLowerCase()}>
                  {displayCollectorOwner(row.owner)}
                </option>
              );
            })}
          </select>
        </label>
        <button type="submit" className="ui-btn-primary">
          Search
        </button>
      </form>

      <div className="mb-4 inline-flex rounded-lg border border-m-border p-0.5" role="tablist" aria-label="Task views">
        <button
          type="button"
          role="tab"
          aria-selected={view === "list"}
          className={`min-h-11 rounded-md px-4 text-sm ${
            view === "list" ? "bg-m-card text-white" : "text-m-text-muted hover:text-white"
          }`}
          onClick={function () {
            setParam("view", "list");
          }}
        >
          List
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "calendar"}
          className={`min-h-11 rounded-md px-4 text-sm ${
            view === "calendar" ? "bg-m-card text-white" : "text-m-text-muted hover:text-white"
          }`}
          onClick={function () {
            setParam("view", "calendar");
          }}
        >
          Calendar
        </button>
      </div>

      {agingUnavailable ? (
        <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200" role="status">
          Open AR aging is empty or unavailable. Create a follow-up task with a customer # and date — it still lands on
          the calendar.
        </p>
      ) : null}
      {!agingUnavailable && exclusion && exclusion.customerCount ? (
        <p className="mb-4 rounded-lg border border-m-border bg-m-card/60 px-3 py-2 text-sm text-m-text-muted" role="status">
          Task List shows overdue customers. {compactCount(exclusion.customerCount)} current / not-yet-due customer
          {exclusion.customerCount === 1 ? "" : "s"} ({compactCount(exclusion.invoiceCount || 0)} invoice
          {exclusion.invoiceCount === 1 ? "" : "s"}, {compactMoney(exclusion.balance || 0)}) stay on Aging and
          Letters.
        </p>
      ) : null}
      {note ? <p className="mb-4 text-xs leading-relaxed text-m-text-muted">{note}</p> : null}
      {error ? (
        <div className="ui-error mb-4" role="alert">
          <p className="text-sm text-red-200/90">{error}</p>
        </div>
      ) : null}

      {loading ? <p className="mb-3 text-xs text-m-text-muted">Refreshing…</p> : null}

      {view === "calendar" ? (
        <CollectionsTaskCalendar
          tasks={tasks}
          selectedDay={selectedDay}
          calendarView={calendarView}
          savingId={savingId}
          onSelectDay={function (day) {
            setParam("day", day);
          }}
          onCalendarView={function (next) {
            setParam("cal", next === "week" ? "week" : "month");
          }}
          onSaveFollowUp={saveFollowUp}
        />
      ) : !tasks.length ? (
        <div className="space-y-4">
          <UiEmpty>
            {agingBanner === "none" && exclusion && exclusion.customerCount
              ? "No overdue customers to chase. Current open AR from the shared aging book stays on Aging and Letters. Create a follow-up with a customer # and date if you still need a calendar row."
              : "No collections tasks yet. Create a follow-up task with a customer and date to place them on the calendar. Aged open AR will join this list when it is available."}
          </UiEmpty>
          {showCreate ? null : (
            <CollectionsCreateTaskForm
              onCreated={function (task) {
                setData(function (prev) {
                  return {
                    ...(prev || {}),
                    tasks: [task],
                    source: "follow-up",
                  };
                });
                setError(null);
              }}
            />
          )}
        </div>
      ) : (
        <div className="ui-card overflow-hidden">
          <div className="overflow-x-auto table-scroll">
            <table className="w-full min-w-[72rem] text-sm">
              <thead>
                <tr className="border-b border-m-border bg-m-card">
                  <th className="px-4 py-3 text-left text-m-text-muted">Customer</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Balance</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Overdue</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Aging</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Days past due</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Invoices</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Oldest due</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Priority</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Status</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Collector</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Follow-up</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map(function (task) {
                  return (
                    <tr key={task.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                      <td className="px-4 py-3 text-white">
                        <Customer360Link customerKey={task.customerKey} id={task.id}>
                          {task.customerName}
                        </Customer360Link>
                        <span className="block text-xs text-m-text-muted">
                          {task.customerKey}
                          {task.branch ? " · " + task.branch : ""}
                          {task.salesman ? " · " + task.salesman : ""}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{compactMoney(task.balance)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{compactMoney(task.overdueBalance)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{task.agingBucket}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{task.daysPastDue || "—"}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">
                        {compactCount(task.invoiceCount)}
                        {task.overdueInvoiceCount ? (
                          <span className="text-xs text-m-text-muted"> · {task.overdueInvoiceCount} past due</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{fmtDate(task.oldestDueDate)}</td>
                      <td className="px-4 py-3">
                        <PriorityBadge priority={task.priority} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{statusLabel(task.status)}</td>
                      <td className="px-4 py-3">
                        <CollectorAssignField
                          customerKey={task.customerKey}
                          customerName={task.customerName}
                          owner={task.owner}
                          collectors={collectors}
                          disabled={savingId === task.id}
                          onSave={function (customerKey, next) {
                            return saveOwner(customerKey, next, task.customerName);
                          }}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <CollectionsFollowUpDateField
                          taskId={task.id}
                          followUpAt={task.followUpAt}
                          disabled={savingId === task.id}
                          onSave={saveFollowUp}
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
    </div>
  );
}
