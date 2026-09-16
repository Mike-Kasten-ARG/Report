"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { DashboardListItem, DashboardScope, DashboardTemplateMeta } from "../../lib/dashboards/types";

function timeLabel(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function scopeLabel(scope: DashboardScope, mine: boolean) {
  if (scope === "tenant") return "Tenant";
  return mine ? "Only you" : "Private";
}

export default function DashboardList() {
  const router = useRouter();
  const search = useSearchParams();
  const [dashboards, setDashboards] = useState<DashboardListItem[]>([]);
  const [templates, setTemplates] = useState<DashboardTemplateMeta[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState<string | null>(null);
  const [createScope, setCreateScope] = useState<DashboardScope>("user");

  const mine = useMemo(
    function () {
      return dashboards.filter(function (row) {
        return row.scope === "user";
      });
    },
    [dashboards]
  );
  const tenant = useMemo(
    function () {
      return dashboards.filter(function (row) {
        return row.scope === "tenant";
      });
    },
    [dashboards]
  );

  useEffect(function () {
    setLoading(true);
    fetch("/api/dashboards")
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        if (data && data.error) setError(data.error);
        else {
          setDashboards(Array.isArray(data.dashboards) ? data.dashboards : []);
          setTemplates(Array.isArray(data.templates) ? data.templates : []);
        }
        setLoading(false);
      })
      .catch(function (e) {
        setError(e && e.message ? e.message : "Failed to load dashboards");
        setLoading(false);
      });
  }, []);

  function rowHref(id: string) {
    return "/mikes-builder/dashboards/" + id + (search.toString() ? "?" + search.toString() : "");
  }

  async function createFrom(opts: {
    templateId?: string;
    copyFromId?: string;
    name?: string;
    key: string;
    scope?: DashboardScope;
  }) {
    if (creating) return;
    setCreating(opts.key);
    setError(null);
    try {
      const res = await fetch("/api/dashboards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: opts.templateId || undefined,
          copyFromId: opts.copyFromId || undefined,
          name: opts.name,
          scope: opts.scope || createScope,
        }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Create failed");
      const qs = search.toString();
      router.push("/mikes-builder/dashboards/" + data.dashboard.id + (qs ? "?" + qs : ""));
    } catch (e: any) {
      setError(e && e.message ? e.message : "Create failed");
      setCreating(null);
    }
  }

  async function remove(id: string, name: string) {
    if (!window.confirm("Delete “" + name + "”? This cannot be undone.")) return;
    try {
      const res = await fetch("/api/dashboards/" + id, { method: "DELETE" });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) throw new Error(data.error || "Delete failed");
      setDashboards(
        dashboards.filter(function (row) {
          return row.id !== id;
        })
      );
    } catch (e: any) {
      setError(e && e.message ? e.message : "Delete failed");
    }
  }

  async function rename(row: DashboardListItem) {
    const next = window.prompt("Rename dashboard", row.name);
    if (next == null) return;
    const name = next.trim();
    if (!name || name === row.name) return;
    try {
      const res = await fetch("/api/dashboards/" + row.id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Rename failed");
      setDashboards(
        dashboards.map(function (item) {
          if (item.id !== row.id) return item;
          return Object.assign({}, item, { name: data.dashboard.name, updatedAt: data.dashboard.updatedAt });
        })
      );
    } catch (e: any) {
      setError(e && e.message ? e.message : "Rename failed");
    }
  }

  function renderTable(rows: DashboardListItem[]) {
    return (
      <div className="bg-m-card border border-m-border rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-m-border text-left text-[11px] uppercase tracking-wide text-m-text-muted">
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Widgets</th>
              <th className="px-4 py-2 font-medium">Scope</th>
              <th className="px-4 py-2 font-medium">Updated</th>
              <th className="px-4 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(function (row) {
              return (
                <tr key={row.id} className="border-b border-m-border/60 hover:bg-m-dark/40">
                  <td className="px-4 py-3">
                    <Link href={rowHref(row.id)} className="text-white font-medium hover:text-m-accent">
                      {row.name}
                    </Link>
                    {row.pinned ? (
                      <span className="ml-2 text-[10px] uppercase tracking-wide text-m-accent">Pinned</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-m-text-muted">
                    {row.widgetCount} widget{row.widgetCount === 1 ? "" : "s"}
                    {row.askLinkCount ? " · " + row.askLinkCount + " Ask Mike" : ""}
                  </td>
                  <td className="px-4 py-3 text-m-text-muted">
                    {scopeLabel(row.scope, row.mine)}
                    {!row.mine && row.ownerUsername ? " · " + row.ownerUsername : ""}
                  </td>
                  <td className="px-4 py-3 text-m-text-muted">{timeLabel(row.updatedAt)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {row.canWrite ? (
                      <button
                        type="button"
                        onClick={function () {
                          rename(row);
                        }}
                        className="text-xs text-m-accent hover:text-white mr-3"
                      >
                        Rename
                      </button>
                    ) : null}
                    {!row.mine ? (
                      <button
                        type="button"
                        onClick={function () {
                          createFrom({
                            copyFromId: row.id,
                            name: row.name + " (copy)",
                            key: "copy-" + row.id,
                            scope: "user",
                          });
                        }}
                        disabled={!!creating}
                        className="text-xs text-m-accent hover:text-white disabled:opacity-50"
                      >
                        {creating === "copy-" + row.id ? "Copying…" : "Copy to mine"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={function () {
                          remove(row.id, row.name);
                        }}
                        className="text-xs text-m-text-muted hover:text-red-300"
                      >
                        Delete
                      </button>
                    )}
                    {row.canWrite && !row.mine ? (
                      <button
                        type="button"
                        onClick={function () {
                          remove(row.id, row.name);
                        }}
                        className="ml-3 text-xs text-m-text-muted hover:text-red-300"
                      >
                        Delete
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-m-text-muted font-semibold">Mike&apos;s Builder</p>
          <h1 className="text-2xl font-bold text-white mt-1">Dashboard Builder</h1>
          <p className="text-sm text-m-text-muted mt-2 max-w-2xl">
            Compose a screen of KPI, chart, table, note, and Ask Mike cards from the same tenant tools Ask Mike
            already uses. Layout is saved; numbers rerun live.{" "}
            <strong className="text-white font-medium">User</strong> scope stays private to you in this tenant.{" "}
            <strong className="text-white font-medium">Tenant</strong> scope is shared with everyone in the tenant.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-m-text-muted">
            New dashboards
            <select
              value={createScope}
              onChange={function (e) {
                setCreateScope(e.target.value === "tenant" ? "tenant" : "user");
              }}
              className="ml-2 bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white"
            >
              <option value="user">Private to me</option>
              <option value="tenant">Shared with tenant</option>
            </select>
          </label>
          <button
            type="button"
            onClick={function () {
              createFrom({ name: "Untitled dashboard", key: "blank", scope: createScope });
            }}
            disabled={!!creating}
            className="px-4 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium disabled:opacity-50"
          >
            {creating === "blank" ? "Creating…" : "Blank dashboard"}
          </button>
        </div>
      </div>

      {error ? (
        <div className="mb-6 bg-red-900/20 border border-red-500/40 rounded-lg p-3 text-sm text-red-200">{error}</div>
      ) : null}

      <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-3">Starter templates</h2>
      <p className="text-xs text-m-text-muted mb-3">
        Read-only starters. Using one copies the layout into a dashboard you own.
      </p>
      <div className="grid md:grid-cols-2 gap-3 mb-10">
        {templates.map(function (tpl) {
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={function () {
                createFrom({ templateId: tpl.id, name: tpl.name, key: tpl.id, scope: createScope });
              }}
              disabled={!!creating}
              className="text-left bg-m-card border border-m-border rounded-lg p-4 hover:border-m-accent/60 disabled:opacity-50"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-white font-semibold">{tpl.name}</h3>
                <span className="text-[11px] text-m-accent">{creating === tpl.id ? "Creating…" : "Copy →"}</span>
              </div>
              <p className="text-sm text-m-text-muted mt-2">{tpl.description}</p>
              <p className="text-[11px] text-m-text-muted mt-3">APIs: {tpl.tools.join(" · ")}</p>
            </button>
          );
        })}
      </div>

      <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-3">Your dashboards</h2>
      {loading ? (
        <p className="text-sm text-m-text-muted">Loading dashboards…</p>
      ) : mine.length === 0 ? (
        <div className="bg-m-card border border-m-border rounded-lg p-6 text-sm text-m-text-muted">
          No private dashboards yet. Start from a template or a blank canvas — that copy is only visible to you unless
          you switch it to tenant scope.
        </div>
      ) : (
        renderTable(mine)
      )}

      <div className="mt-10">
        <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-3">Shared with this tenant</h2>
        <p className="text-xs text-m-text-muted mb-3">
          Tenant-scoped dashboards. Anyone with Mike&apos;s Builder can open and edit them. Copy one to keep a private
          version.
        </p>
        {!loading && tenant.length === 0 ? (
          <div className="bg-m-card border border-m-border rounded-lg p-6 text-sm text-m-text-muted">
            No tenant-shared dashboards yet.
          </div>
        ) : !loading ? (
          renderTable(tenant)
        ) : null}
      </div>
    </div>
  );
}
