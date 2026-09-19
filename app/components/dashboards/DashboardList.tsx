"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { compareDashboardOpened, fetchCoder2LastOpened } from "../../lib/dashboards/lastOpenedRead";
import type { DashboardListItem, DashboardScope, DashboardTemplateMeta } from "../../lib/dashboards/types";
import {
  BuilderEmpty,
  BuilderError,
  BuilderLoading,
  BuilderSteps,
  BuilderTemplateSkeleton,
  builderPrimaryBtn,
  toolListLabel,
} from "../builder/chrome";
import DashboardThumb from "./DashboardThumb";

function timeLabel(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function scopeLabel(scope: DashboardScope, mine: boolean) {
  if (scope === "tenant") return "Shared with tenant";
  return mine ? "Only you" : "Private";
}

function applyOpened(rows: DashboardListItem[], opened: Record<string, string>): DashboardListItem[] {
  return rows.map(function (row) {
    return Object.assign({}, row, { lastOpenedAt: opened[row.id] || row.lastOpenedAt || null });
  });
}

function sortOpened(rows: DashboardListItem[]) {
  return rows.slice().sort(function (a, b) {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return compareDashboardOpened(a.updatedAt, a.lastOpenedAt, b.updatedAt, b.lastOpenedAt);
  });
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
  const [showArchived, setShowArchived] = useState(false);

  const active = useMemo(
    function () {
      return dashboards.filter(function (row) {
        return !row.archived;
      });
    },
    [dashboards]
  );
  const mine = useMemo(
    function () {
      return sortOpened(
        active.filter(function (row) {
          return row.scope === "user";
        })
      );
    },
    [active]
  );
  const tenant = useMemo(
    function () {
      return sortOpened(
        active.filter(function (row) {
          return row.scope === "tenant";
        })
      );
    },
    [active]
  );
  const archived = useMemo(
    function () {
      return sortOpened(
        dashboards.filter(function (row) {
          return row.archived;
        })
      );
    },
    [dashboards]
  );

  const copiesByTemplate = useMemo(
    function () {
      const map: Record<string, DashboardListItem[]> = {};
      const owned = sortOpened(
        active.filter(function (row) {
          return row.mine;
        })
      );
      for (let i = 0; i < owned.length; i++) {
        const id = owned[i].templateId;
        if (!id) continue;
        if (!map[id]) map[id] = [];
        map[id].push(owned[i]);
      }
      return map;
    },
    [active]
  );

  function firstUntitledDraft(rows: DashboardListItem[]) {
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].mine && rows[i].draft && /^untitled dashboard(?: \(\d+\))?$/i.test(rows[i].name)) return rows[i];
    }
    return null;
  }

  const emptyUntitled = useMemo(
    function () {
      return firstUntitledDraft(createScope === "tenant" ? tenant : mine);
    },
    [createScope, mine, tenant]
  );
  const emptyUntitledUser = useMemo(
    function () {
      return firstUntitledDraft(mine);
    },
    [mine]
  );

  const loadList = useCallback(function () {
    setLoading(true);
    setError(null);
    Promise.all([fetch("/api/dashboards?archived=1"), fetchCoder2LastOpened()])
      .then(function (pair) {
        return pair[0].json().then(function (data) {
          return { data: data, opened: pair[1] };
        });
      })
      .then(function (bundle) {
        const data = bundle.data;
        if (data && data.error) setError(data.error);
        else {
          const rows = Array.isArray(data.dashboards) ? data.dashboards : [];
          setDashboards(applyOpened(rows, bundle.opened));
          setTemplates(Array.isArray(data.templates) ? data.templates : []);
        }
        setLoading(false);
      })
      .catch(function (e) {
        setError(e && e.message ? e.message : "Failed to load dashboards");
        setLoading(false);
      });
  }, []);

  useEffect(
    function () {
      loadList();
    },
    [loadList]
  );

  function rowHref(id: string) {
    return "/mikes-builder/dashboards/" + id + (search.toString() ? "?" + search.toString() : "");
  }

  async function createFrom(opts: {
    templateId?: string;
    copyFromId?: string;
    name?: string;
    key: string;
    scope?: DashboardScope;
    reuseEmpty?: boolean;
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
          reuseEmpty: opts.reuseEmpty !== false,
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

  async function archive(id: string, name: string) {
    if (!window.confirm("Archive “" + name + "”? You can restore it later.")) return;
    try {
      const res = await fetch("/api/dashboards/" + id, { method: "DELETE" });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) throw new Error(data.error || "Archive failed");
      setDashboards(
        dashboards.map(function (row) {
          if (row.id !== id) return row;
          return Object.assign({}, row, { archived: true });
        })
      );
    } catch (e: any) {
      setError(e && e.message ? e.message : "Archive failed");
    }
  }

  async function restore(id: string) {
    try {
      const res = await fetch("/api/dashboards/" + id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: false }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Restore failed");
      setDashboards(
        dashboards.map(function (row) {
          if (row.id !== id) return row;
          return Object.assign({}, row, { archived: false });
        })
      );
    } catch (e: any) {
      setError(e && e.message ? e.message : "Restore failed");
    }
  }

  async function removePermanent(id: string, name: string) {
    if (!window.confirm("Permanently delete “" + name + "”? This cannot be undone.")) return;
    try {
      const res = await fetch("/api/dashboards/" + id + "?permanent=1", { method: "DELETE" });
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

  function renderTable(rows: DashboardListItem[], kind: "mine" | "tenant" | "archived") {
    return (
      <div className="bg-m-card border border-m-border rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-m-border text-left text-[11px] uppercase tracking-wide text-m-text-muted">
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Cards</th>
              <th className="px-4 py-2 font-medium">Who can see it</th>
              <th className="px-4 py-2 font-medium">Updated</th>
              <th className="px-4 py-2 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(function (row) {
              return (
                <tr key={row.id} className="border-b border-m-border/60 hover:bg-m-dark/40">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <DashboardThumb widgetTypes={row.widgetTypes || []} draft={row.draft} archived={row.archived} />
                      <div className="min-w-0">
                        <Link href={rowHref(row.id)} className="text-white font-medium hover:text-m-accent">
                          {row.name}
                        </Link>
                        {row.draft ? (
                          <span className="ml-2 text-[10px] uppercase tracking-wide text-amber-300">Draft</span>
                        ) : null}
                        {row.pinned ? (
                          <span className="ml-2 text-[10px] uppercase tracking-wide text-m-accent">Pinned</span>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-m-text-muted">
                    {row.widgetCount} card{row.widgetCount === 1 ? "" : "s"}
                    {row.askLinkCount ? " · " + row.askLinkCount + " Ask Mike" : ""}
                  </td>
                  <td className="px-4 py-3 text-m-text-muted">
                    {scopeLabel(row.scope, row.mine)}
                    {!row.mine && row.ownerUsername ? " · " + row.ownerUsername : ""}
                  </td>
                  <td className="px-4 py-3 text-m-text-muted">{timeLabel(row.lastOpenedAt || row.updatedAt)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Link href={rowHref(row.id)} className="text-xs text-m-accent hover:text-white mr-3">
                      Open
                    </Link>
                    {kind === "archived" ? (
                      <>
                        {row.canWrite ? (
                          <button
                            type="button"
                            onClick={function () {
                              restore(row.id);
                            }}
                            className="text-xs text-m-accent hover:text-white mr-3"
                          >
                            Restore
                          </button>
                        ) : null}
                        {row.canWrite ? (
                          <button
                            type="button"
                            onClick={function () {
                              removePermanent(row.id, row.name);
                            }}
                            className="text-xs text-m-text-muted hover:text-red-300"
                          >
                            Delete forever
                          </button>
                        ) : null}
                      </>
                    ) : (
                      <>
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
                                reuseEmpty: false,
                              });
                            }}
                            disabled={!!creating}
                            className="text-xs text-m-accent hover:text-white disabled:opacity-50 mr-3"
                          >
                            {creating === "copy-" + row.id ? "Copying…" : "Copy to mine"}
                          </button>
                        ) : null}
                        {row.canWrite ? (
                          <button
                            type="button"
                            onClick={function () {
                              archive(row.id, row.name);
                            }}
                            className="text-xs text-m-text-muted hover:text-amber-200"
                          >
                            Archive
                          </button>
                        ) : null}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  const firstRun = !loading && mine.length === 0 && tenant.length === 0;
  const qs = search.toString() ? "?" + search.toString() : "";

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-m-text-muted font-semibold">Mike&apos;s Builder</p>
          <h1 className="text-2xl font-bold text-white mt-1">Dashboard Builder</h1>
          <p className="text-sm text-m-text-muted mt-2 max-w-2xl leading-relaxed">
            Build a live screen of KPI, chart, table, note, and Ask Mike cards. Layout is saved; numbers refresh when
            you open it. <strong className="text-white font-medium">Private to me</strong> stays on your list.{" "}
            <strong className="text-white font-medium">Shared with tenant</strong> is visible and editable by everyone
            here.
          </p>
          <p className="text-xs text-m-text-muted mt-2">
            Need a printable page instead?{" "}
            <Link href={"/mikes-report-builder" + qs} className="text-m-accent hover:text-white">
              Open Report Builder
            </Link>
          </p>
        </div>
        <div className="flex flex-col items-stretch sm:items-end gap-2">
          <label className="text-xs text-m-text-muted">
            Who can see new dashboards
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
              if (emptyUntitled) {
                router.push(rowHref(emptyUntitled.id));
                return;
              }
              createFrom({ name: "Untitled dashboard", key: "blank", scope: createScope });
            }}
            disabled={!!creating}
            className={builderPrimaryBtn}
          >
            {creating === "blank" ? "Opening…" : emptyUntitled ? "Resume blank draft" : "Start blank dashboard"}
          </button>
        </div>
      </div>

      {error ? <BuilderError message={error} onRetry={loadList} /> : null}

      {firstRun ? (
        <BuilderSteps
          steps={[
            {
              title: "Pick a starter",
              body: "Templates copy into a dashboard you own. Leave “Who can see” on Private to me until you are ready to share.",
            },
            {
              title: "Add cards",
              body: "Drop in KPIs, charts, tables, notes, or Ask Mike. Sidebar year/month/branch apply to every card.",
            },
            {
              title: "Save the layout",
              body: "Save keeps the cards. Numbers rerun live — they are not frozen. Pin one to keep it at the top of your list.",
            },
          ]}
        />
      ) : null}

      <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-1">Starter templates</h2>
      <p className="text-xs text-m-text-muted mb-3">
        {firstRun
          ? "Best first step. Using a template copies the layout into a dashboard you can edit."
          : "Read-only starters. A new copy gets a unique name so Executive snapshot / Sales flash do not pile up."}
      </p>
      {loading ? (
        <BuilderTemplateSkeleton />
      ) : (
        <div className="grid md:grid-cols-2 gap-3 mb-10">
          {templates.map(function (tpl) {
            const copies = copiesByTemplate[tpl.id] || [];
            const latest = copies[0];
            const draftCopy = copies.filter(function (row) {
              return row.draft;
            })[0];
            return (
              <div key={tpl.id} className="text-left bg-m-card border border-m-border rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <DashboardThumb widgetTypes={["kpi", "table", "ask"]} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-white font-semibold">{tpl.name}</h3>
                      <div className="flex items-center gap-2 shrink-0">
                        {copies.length && !draftCopy ? (
                          <button
                            type="button"
                            onClick={function () {
                              createFrom({
                                templateId: tpl.id,
                                name: tpl.name,
                                key: tpl.id + "-new",
                                scope: createScope,
                                reuseEmpty: false,
                              });
                            }}
                            disabled={!!creating}
                            className="text-[11px] text-m-text-muted hover:text-white disabled:opacity-50"
                          >
                            {creating === tpl.id + "-new" ? "Creating…" : "New copy"}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={function () {
                            if (draftCopy) {
                              router.push(rowHref(draftCopy.id));
                              return;
                            }
                            createFrom({
                              templateId: tpl.id,
                              name: tpl.name,
                              key: tpl.id,
                              scope: createScope,
                              reuseEmpty: true,
                            });
                          }}
                          disabled={!!creating}
                          className="text-[11px] text-m-accent disabled:opacity-50"
                        >
                          {creating === tpl.id ? "Creating…" : draftCopy ? "Resume draft" : "Use template"}
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-m-text-muted mt-2 leading-relaxed">{tpl.description}</p>
                    <p className="text-[11px] text-m-text-muted mt-3">Uses {toolListLabel(tpl.tools)}</p>
                    {copies.length ? (
                      <p className="text-[11px] text-amber-200/90 mt-2">
                        You already have {copies.length} {copies.length === 1 ? "copy" : "copies"}.{" "}
                        {latest ? (
                          <Link href={rowHref(latest.id)} className="text-m-accent hover:text-white">
                            Open {latest.name}
                          </Link>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-3">
        Your dashboards{!loading && mine.length ? " (" + mine.length + ")" : ""}
        <span className="normal-case tracking-normal font-normal text-m-text-muted ml-2">
          sorted by last opened when available, else recently updated
        </span>
      </h2>
      {loading ? (
        <BuilderLoading label="Loading dashboards…" />
      ) : mine.length === 0 ? (
        <BuilderEmpty
          title="No private dashboards yet"
          body="No private dashboards yet. Start from a template or a blank canvas — that copy is only visible to you unless you switch it to tenant scope."
          action={
            <button
              type="button"
              onClick={function () {
                if (emptyUntitledUser) {
                  router.push(rowHref(emptyUntitledUser.id));
                  return;
                }
                createFrom({ name: "Untitled dashboard", key: "blank", scope: "user" });
              }}
              disabled={!!creating}
              className={builderPrimaryBtn}
            >
              {creating === "blank" ? "Opening…" : emptyUntitledUser ? "Resume blank draft" : "Start blank dashboard"}
            </button>
          }
        />
      ) : (
        renderTable(mine, "mine")
      )}

      {!loading && (tenant.length > 0 || !firstRun) ? (
        <div className="mt-10">
          <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-3">Shared with this tenant</h2>
          <p className="text-xs text-m-text-muted mb-3">
            Tenant-scoped dashboards. Anyone with Mike&apos;s Builder can open and edit them. Copy one to keep a private
            version.
          </p>
          {tenant.length === 0 ? (
            <p className="text-sm text-m-text-muted">
              No tenant-shared dashboards yet. Set Who can see to Shared with tenant when you create or save one.
            </p>
          ) : (
            renderTable(tenant, "tenant")
          )}
        </div>
      ) : null}

      {!loading && archived.length > 0 ? (
        <div className="mt-10">
          <button
            type="button"
            onClick={function () {
              setShowArchived(!showArchived);
            }}
            className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-3 hover:text-white"
          >
            Archived ({archived.length}) {showArchived ? "▾" : "▸"}
          </button>
          {showArchived ? renderTable(archived, "archived") : null}
        </div>
      ) : null}
    </div>
  );
}
