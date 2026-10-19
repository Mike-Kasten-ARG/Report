"use client";

import { FormEvent, useEffect, useState } from "react";
import { AUDIT_ACTION_LABELS } from "../lib/audit/actions";
import { tenantUiLabel } from "../lib/auth/tenantFilter";
import { PickOneOrFallback } from "./PickOneTenantNotice";

type TenantOpt = { id: string; name: string; companyTag: string };
type UserOpt = { id: string; username: string };
type ActionOpt = { value: string; label: string };
type AuditEvent = {
  id: string;
  tenantId: string | null;
  tenantName: string | null;
  tenantCompanyTag: string | null;
  actorUserId: string | null;
  actorUsername: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  before: unknown;
  after: unknown;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

export type AuditTrailViewProps = {
  apiPath: string;
  eyebrow: string;
  description: string;
  showTenantFilter: boolean;
  showTenantColumn: boolean;
};

function ymd(d: Date) {
  return d.toISOString().slice(0, 10);
}

function defaultFrom() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 90);
  return ymd(d);
}

function actionLabel(action: string) {
  return AUDIT_ACTION_LABELS[action] || action;
}

function formatWhen(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso || "—";
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function prettyJson(value: unknown) {
  if (value == null) return "";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function tenantLabel(ev: AuditEvent) {
  const mapped = tenantUiLabel({
    name: ev.tenantName,
    companyTag: ev.tenantCompanyTag,
  });
  if (ev.tenantName || ev.tenantCompanyTag) return mapped;
  if (ev.tenantId) return ev.tenantId;
  return "Global";
}

export default function AuditTrailView(props: AuditTrailViewProps) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(50);
  const [offset, setOffset] = useState(0);
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [actions, setActions] = useState<ActionOpt[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [actorUserId, setActorUserId] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(function () {
    return ymd(new Date());
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<AuditEvent | null>(null);

  function queryString(nextOffset: number) {
    const params = new URLSearchParams();
    if (props.showTenantFilter && tenantId) params.set("tenantId", tenantId);
    if (actorUserId) params.set("actorUserId", actorUserId);
    if (action) params.set("action", action);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    params.set("limit", "50");
    params.set("offset", String(nextOffset));
    return params.toString();
  }

  async function load(nextOffset: number) {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(props.apiPath + "?" + queryString(nextOffset));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load audit trail");
      if (data.dbError) setError(String(data.dbError));
      setEvents(Array.isArray(data.events) ? data.events : []);
      setTotal(Number(data.total) || 0);
      setLimit(Number(data.limit) || 50);
      setOffset(Number(data.offset) || 0);
      if (Array.isArray(data.tenants)) setTenants(data.tenants);
      if (Array.isArray(data.users)) setUsers(data.users);
      if (Array.isArray(data.actions)) setActions(data.actions);
      setSelected(null);
    } catch (e: any) {
      setError(e && e.message ? String(e.message) : "Failed to load audit trail");
    }
    setLoading(false);
  }

  useEffect(function () {
    load(0);
    // initial load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onFilter(e: FormEvent) {
    e.preventDefault();
    load(0);
  }

  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = offset + events.length;
  const canPrev = offset > 0;
  const canNext = offset + events.length < total;
  const colCount = props.showTenantColumn ? 5 : 4;
  const filterCols = props.showTenantFilter ? "lg:grid-cols-5" : "lg:grid-cols-4";

  return (
    <div className="max-w-6xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">{props.eyebrow}</p>
      <h1 className="text-2xl font-bold text-white mb-1">Audit Trail</h1>
      <p className="text-sm text-m-text-muted mb-6">{props.description}</p>

      {error ? (
        <PickOneOrFallback
          error={error}
          fallback={
            <p className="mb-4 text-sm text-red-300" role="alert">
              {error}
            </p>
          }
        />
      ) : null}

      <form onSubmit={onFilter} className="bg-m-card border border-m-border rounded-lg p-4 mb-6">
        <div className={"grid gap-3 md:grid-cols-2 " + filterCols}>
          {props.showTenantFilter ? (
            <div>
              <label htmlFor="audit-tenant" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
                Tenant
              </label>
              <select
                id="audit-tenant"
                value={tenantId}
                onChange={function (e) {
                  setTenantId(e.target.value);
                }}
                className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
              >
                <option value="">All tenants</option>
                <option value="global">Global (no tenant)</option>
                {tenants.map(function (t) {
                  return (
                    <option key={t.id} value={t.id}>
                      {tenantUiLabel(t)}
                    </option>
                  );
                })}
              </select>
            </div>
          ) : null}
          <div>
            <label htmlFor="audit-user" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              User
            </label>
            <select
              id="audit-user"
              value={actorUserId}
              onChange={function (e) {
                setActorUserId(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="">All users</option>
              {users.map(function (u) {
                return (
                  <option key={u.id} value={u.id}>
                    {u.username}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label htmlFor="audit-action" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Action type
            </label>
            <select
              id="audit-action"
              value={action}
              onChange={function (e) {
                setAction(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="">All actions</option>
              {actions.map(function (a) {
                return (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label htmlFor="audit-from" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              From
            </label>
            <input
              id="audit-from"
              type="date"
              value={from}
              onChange={function (e) {
                setFrom(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            />
          </div>
          <div>
            <label htmlFor="audit-to" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              To
            </label>
            <input
              id="audit-to"
              type="date"
              value={to}
              onChange={function (e) {
                setTo(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="mt-4 px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          Apply filters
        </button>
      </form>

      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-m-text-muted">
          {loading ? "Loading…" : total ? "Showing " + pageStart + "–" + pageEnd + " of " + total : "No events"}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={loading || !canPrev}
            onClick={function () {
              load(Math.max(0, offset - limit));
            }}
            className="px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={loading || !canNext}
            onClick={function () {
              load(offset + limit);
            }}
            className="px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-m-border rounded-lg">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-m-border bg-m-card">
              <th className="px-3 py-2 text-left text-m-text-muted font-medium">When</th>
              <th className="px-3 py-2 text-left text-m-text-muted font-medium">User</th>
              <th className="px-3 py-2 text-left text-m-text-muted font-medium">Action</th>
              {props.showTenantColumn ? (
                <th className="px-3 py-2 text-left text-m-text-muted font-medium">Tenant</th>
              ) : null}
              <th className="px-3 py-2 text-left text-m-text-muted font-medium">Summary</th>
            </tr>
          </thead>
          <tbody>
            {!loading && events.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="px-3 py-6 text-m-text-muted text-center">
                  No audit events in this range.
                </td>
              </tr>
            ) : null}
            {events.map(function (ev) {
              const open = selected && selected.id === ev.id;
              return (
                <tr
                  key={ev.id}
                  role="button"
                  tabIndex={0}
                  aria-expanded={!!open}
                  onClick={function () {
                    setSelected(open ? null : ev);
                  }}
                  onKeyDown={function (e) {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelected(open ? null : ev);
                    }
                  }}
                  className={
                    "border-b border-m-border/50 cursor-pointer hover:bg-m-card/50 " + (open ? "bg-m-card" : "")
                  }
                >
                  <td className="px-3 py-2 text-white whitespace-nowrap">{formatWhen(ev.createdAt)}</td>
                  <td className="px-3 py-2 text-white">{ev.actorUsername || "—"}</td>
                  <td className="px-3 py-2 text-m-text-muted whitespace-nowrap">{actionLabel(ev.action)}</td>
                  {props.showTenantColumn ? (
                    <td className="px-3 py-2 text-m-text-muted whitespace-nowrap">{tenantLabel(ev)}</td>
                  ) : null}
                  <td className="px-3 py-2 text-white">{ev.summary}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selected ? (
        <div className="mt-4 bg-m-card border border-m-border rounded-lg p-4">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-white">{actionLabel(selected.action)}</h2>
              <p className="text-xs text-m-text-muted mt-1">
                {formatWhen(selected.createdAt)} · {selected.actorUsername || "unknown"}
                {props.showTenantColumn ? " · " + tenantLabel(selected) : ""}
                {selected.entityType ? " · " + selected.entityType : ""}
                {selected.entityId ? " · " + selected.entityId : ""}
              </p>
              {selected.ip ? <p className="text-xs text-m-text-muted mt-1">IP {selected.ip}</p> : null}
            </div>
            <button
              type="button"
              onClick={function () {
                setSelected(null);
              }}
              className="px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent"
            >
              Close
            </button>
          </div>
          <p className="text-sm text-white mb-4">{selected.summary}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Before</p>
              <pre className="text-xs text-m-text bg-m-dark border border-m-border rounded p-3 overflow-auto max-h-80 whitespace-pre-wrap">
                {prettyJson(selected.before) || "—"}
              </pre>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">After</p>
              <pre className="text-xs text-m-text bg-m-dark border border-m-border rounded p-3 overflow-auto max-h-80 whitespace-pre-wrap">
                {prettyJson(selected.after) || "—"}
              </pre>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-m-text-muted">Click a row to inspect before/after JSON.</p>
      )}
    </div>
  );
}
