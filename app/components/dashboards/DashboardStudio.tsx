"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../../lib/nav/tabs";
import { openAskMike } from "../../lib/askMikeOpen";
import { blankWidget } from "../../lib/dashboards/templates";
import {
  buildDashboardAskPrompt,
  isDraftLayout,
  normalizeAskLink,
  normalizeLayout,
  normalizeWidth,
} from "../../lib/dashboards/normalize";
import type {
  DashboardAskLink,
  DashboardLayout,
  DashboardResolvedMap,
  DashboardScope,
  DashboardWidget,
  SavedDashboard,
} from "../../lib/dashboards/types";
import { DASHBOARD_BUILDER_HOME_SCREEN_PATH } from "../../lib/dashboardBuilder/contract";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";
import { BuilderEmpty, BuilderError, BuilderLoading, builderPrimaryBtn, builderSecondaryBtn, toolLabel } from "../builder/chrome";
import Icon from "../icons/Icon";
import PickOneTenantNotice from "../PickOneTenantNotice";
import DashboardWidgetCard from "./DashboardWidgetCard";

const WIDGET_LABEL: Record<string, string> = {
  kpi: "KPI strip",
  chart: "Chart",
  table: "Data table",
  text: "Note",
  ask: "Ask Mike",
};

function anyWidgetPickOne(resolved: DashboardResolvedMap) {
  const ids = Object.keys(resolved);
  for (let i = 0; i < ids.length; i++) {
    const item = resolved[ids[i]];
    if (item && !item.ok && isPickOneTenantError(item.error)) return true;
  }
  return false;
}

function filterQuery(search: URLSearchParams) {
  const params = new URLSearchParams();
  ["year", "month", "salesman", "branch"].forEach(function (key) {
    const value = search.get(key);
    if (value && value !== "all") params.set(key, value);
  });
  return params.toString();
}

export default function DashboardStudio({ id }: { id: string }) {
  const search = useSearchParams();
  const { data: session } = useSession();
  const isMaster = !!(session && session.user && session.user.isMaster);
  const allowedTabs = session && session.user ? session.user.allowedTabs : null;
  const canAskMike = canAccessTab({ isMaster: isMaster, allowedTabs: allowedTabs }, ASK_MIKE_TAB_ID);
  const qs = useMemo(
    function () {
      return filterQuery(search);
    },
    [search]
  );
  const [dashboard, setDashboard] = useState<SavedDashboard | null>(null);
  const [layout, setLayout] = useState<DashboardLayout | null>(null);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<DashboardScope>("user");
  const [pinned, setPinned] = useState(false);
  const [resolved, setResolved] = useState<DashboardResolvedMap>({});
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [askDraft, setAskDraft] = useState("");
  const [askDraftName, setAskDraftName] = useState("");
  const [askSaving, setAskSaving] = useState(false);
  const [homeDashboardId, setHomeDashboardId] = useState<string | null>(null);
  const [homeBusy, setHomeBusy] = useState(false);

  const load = useCallback(
    async function () {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/dashboards/" + id);
        const data = await res.json();
        if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Failed to load");
        setDashboard(data.dashboard);
        setLayout(normalizeLayout(data.dashboard.layout));
        setName(data.dashboard.name);
        setScope(data.dashboard.scope === "tenant" ? "tenant" : "user");
        setPinned(!!data.dashboard.pinned);
      } catch (e: any) {
        setError(e && e.message ? e.message : "Failed to load");
      } finally {
        setLoading(false);
      }
    },
    [id]
  );

  useEffect(
    function () {
      load();
    },
    [load]
  );

  useEffect(
    function () {
      let cancelled = false;
      fetch(DASHBOARD_BUILDER_HOME_SCREEN_PATH)
        .then(function (res) {
          return res.json().then(function (data) {
            return { ok: res.ok, data: data };
          });
        })
        .then(function (payload) {
          if (cancelled || !payload.ok || !payload.data) return;
          const next = payload.data.dashboardId ? String(payload.data.dashboardId) : "";
          setHomeDashboardId(next || null);
        })
        .catch(function () {
          if (!cancelled) setHomeDashboardId(null);
        });
      return function () {
        cancelled = true;
      };
    },
    [id]
  );

  const refreshPreview = useCallback(
    async function (nextLayout: DashboardLayout) {
      setResolving(true);
      try {
        const res = await fetch("/api/dashboards/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            layout: nextLayout,
            year: search.get("year") || "all",
            month: search.get("month") || "all",
            salesman: search.get("salesman") || "all",
            branch: search.get("branch") || "all",
          }),
        });
        const data = await res.json();
        if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Preview failed");
        setResolved(data.resolved && typeof data.resolved === "object" ? data.resolved : {});
        setStatus("Numbers refreshed · layout is saved, metrics are not frozen");
      } catch (e: any) {
        setError(e && e.message ? e.message : "Preview failed");
      } finally {
        setResolving(false);
      }
    },
    [search]
  );

  useEffect(
    function () {
      if (!layout) return;
      refreshPreview(layout);
    },
    [layout, refreshPreview]
  );

  const canEdit = !!(dashboard && dashboard.canWrite);
  const draftPreview = layout ? isDraftLayout(layout) : true;
  const emptyLeave = !!(dashboard && dashboard.mine && draftPreview);
  const isHomeScreen = !!(dashboard && homeDashboardId === dashboard.id);
  const archivedDashboard = !!(layout && layout.archived);

  async function setAsHomeScreen() {
    if (!dashboard || archivedDashboard || homeBusy) return;
    setHomeBusy(true);
    setError(null);
    try {
      const res = await fetch(DASHBOARD_BUILDER_HOME_SCREEN_PATH, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dashboardId: dashboard.id }),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Could not set home screen");
      setHomeDashboardId(dashboard.id);
      setStatus("This dashboard is your home screen after login");
    } catch (e: any) {
      setError(e && e.message ? e.message : "Could not set home screen");
    } finally {
      setHomeBusy(false);
    }
  }

  async function clearHomeScreen() {
    if (!dashboard || homeBusy) return;
    setHomeBusy(true);
    setError(null);
    try {
      const res = await fetch(DASHBOARD_BUILDER_HOME_SCREEN_PATH, { method: "DELETE" });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Could not clear home screen");
      setHomeDashboardId(null);
      setStatus("Home screen cleared · login opens overview");
    } catch (e: any) {
      setError(e && e.message ? e.message : "Could not clear home screen");
    } finally {
      setHomeBusy(false);
    }
  }

  useEffect(
    function () {
      function onBeforeUnload(e: BeforeUnloadEvent) {
        if (!emptyLeave) return;
        e.preventDefault();
        e.returnValue = "";
      }
      window.addEventListener("beforeunload", onBeforeUnload);
      return function () {
        window.removeEventListener("beforeunload", onBeforeUnload);
      };
    },
    [emptyLeave]
  );

  function confirmLeave() {
    if (!emptyLeave) return true;
    return window.confirm(
      "This dashboard is still empty. Leave anyway? Archive it from the list if you do not need another Untitled dashboard."
    );
  }

  const selected = useMemo(
    function () {
      if (!layout || !selectedId) return null;
      for (let i = 0; i < layout.widgets.length; i++) {
        if (layout.widgets[i].id === selectedId) return layout.widgets[i];
      }
      return null;
    },
    [layout, selectedId]
  );

  function patchLayout(next: DashboardLayout) {
    setLayout(next);
  }

  function updateWidgets(widgets: DashboardWidget[]) {
    if (!layout) return;
    patchLayout(Object.assign({}, layout, { widgets: widgets }));
  }

  async function save() {
    if (!layout || !dashboard || !canEdit) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboards/" + id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name, layout: layout, scope: scope, pinned: pinned }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Save failed");
      setDashboard(data.dashboard);
      setScope(data.dashboard.scope === "tenant" ? "tenant" : "user");
      setPinned(!!data.dashboard.pinned);
      setStatus("Saved");
    } catch (e: any) {
      setError(e && e.message ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  function addWidget(type: DashboardWidget["type"]) {
    if (!layout) return;
    const widget = blankWidget(type);
    updateWidgets(layout.widgets.concat([widget]));
    setSelectedId(widget.id);
  }

  function moveWidget(widgetId: string, dir: number) {
    if (!layout) return;
    const idx = layout.widgets.findIndex(function (w) {
      return w.id === widgetId;
    });
    if (idx < 0) return;
    const next = layout.widgets.slice();
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    updateWidgets(next);
  }

  function removeWidget(widgetId: string) {
    if (!layout) return;
    updateWidgets(
      layout.widgets.filter(function (w) {
        return w.id !== widgetId;
      })
    );
    if (selectedId === widgetId) setSelectedId(null);
  }

  function patchWidget(widgetId: string, patch: Partial<DashboardWidget>) {
    if (!layout) return;
    updateWidgets(
      layout.widgets.map(function (w) {
        if (w.id !== widgetId) return w;
        return Object.assign({}, w, patch);
      })
    );
  }

  function summarize() {
    if (!layout) return;
    openAskMike(buildDashboardAskPrompt({ name: name || "Untitled dashboard", layout: layout }));
  }

  async function saveAskLink() {
    if (!layout || !canAskMike) return;
    const prompt = askDraft.trim();
    if (!prompt) return;
    setAskSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/ask/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: askDraftName.trim() || name + " prompt",
          prompt: prompt,
          mode: "normal",
        }),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      const savedId = data && data.prompt && data.prompt.id ? String(data.prompt.id) : "";
      const link = normalizeAskLink({
        name: (data && data.prompt && data.prompt.name) || askDraftName || name,
        prompt: (data && data.prompt && data.prompt.prompt) || prompt,
        mode: (data && data.prompt && data.prompt.mode) || "normal",
        savedPromptId: savedId || undefined,
      });
      if (!link) throw new Error("Could not attach prompt");
      if (!res.ok) {
        link.savedPromptId = undefined;
        setStatus("Linked on this dashboard (Ask Mike saved list unavailable: " + (data.error || res.status) + ")");
      } else {
        setStatus("Saved to Ask Mike and linked on this dashboard");
      }
      patchLayout(Object.assign({}, layout, { askLinks: layout.askLinks.concat([link]) }));
      setAskDraft("");
      setAskDraftName("");
    } catch (e: any) {
      setError(e && e.message ? e.message : "Could not save Ask Mike prompt");
    } finally {
      setAskSaving(false);
    }
  }

  function removeAskLink(linkId: string) {
    if (!layout) return;
    patchLayout(
      Object.assign({}, layout, {
        askLinks: layout.askLinks.filter(function (link) {
          return link.id !== linkId;
        }),
      })
    );
  }

  if (loading) {
    return <BuilderLoading label="Opening dashboard…" />;
  }
  if (!layout || !dashboard) {
    return (
      <div className="max-w-xl">
        <BuilderError message={error || "Dashboard not found"} />
        <Link href={"/mikes-builder/dashboards" + (qs ? "?" + qs : "")} className="text-sm text-m-accent inline-block">
          ← Back to Dashboard Builder
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-m-text-muted font-semibold">Mike&apos;s Builder</p>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            {canEdit ? (
              <input
                value={name}
                aria-label="Dashboard name"
                onChange={function (e) {
                  setName(e.target.value);
                }}
                className="bg-transparent text-2xl font-bold text-white border-b border-transparent focus:border-m-accent outline-none min-w-[12rem]"
                placeholder="Dashboard name"
              />
            ) : (
              <h1 className="text-2xl font-bold text-white">{name}</h1>
            )}
            {draftPreview ? (
              <span className="text-[10px] uppercase tracking-wide text-amber-300 shrink-0">Draft</span>
            ) : null}
          </div>
          <p className="text-xs text-m-text-muted mt-2">
            {dashboard.scope === "tenant" ? "Shared with tenant" : "Private to you"}
            {dashboard.ownerUsername && !dashboard.mine ? " · " + dashboard.ownerUsername : ""}
            {" · "}
            <Link
              href={"/mikes-builder/dashboards" + (qs ? "?" + qs : "")}
              className="text-m-accent hover:text-white"
              onClick={function (e) {
                if (!confirmLeave()) e.preventDefault();
              }}
            >
              Back to Dashboard Builder
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canAskMike ? (
            <button type="button" onClick={summarize} className={builderSecondaryBtn}>
              Summarize with Ask Mike
            </button>
          ) : null}
          {isHomeScreen ? (
            <>
              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium text-m-accent px-2 py-1.5 min-h-9"
                title="This dashboard opens after you sign in"
              >
                <Icon name="circle-check" size={16} />
                Home Screen
              </span>
              <button
                type="button"
                onClick={clearHomeScreen}
                disabled={homeBusy}
                className={builderSecondaryBtn}
              >
                {homeBusy ? "Clearing…" : "Clear home screen"}
              </button>
            </>
          ) : archivedDashboard ? null : (
            <button type="button" onClick={setAsHomeScreen} disabled={homeBusy} className={builderSecondaryBtn}>
              {homeBusy ? "Saving…" : "Set as Home Screen"}
            </button>
          )}
          {canEdit ? (
            <>
              <label className="text-xs text-m-text-muted flex items-center gap-1">
                Who can see this
                <select
                  value={scope}
                  disabled={!dashboard.mine}
                  onChange={function (e) {
                    setScope(e.target.value === "tenant" ? "tenant" : "user");
                  }}
                  className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-xs text-white disabled:opacity-60"
                  title={dashboard.mine ? "Owner can change who sees this" : "Only the owner can change who sees this"}
                >
                  <option value="user">Private to me</option>
                  <option value="tenant">Shared with tenant</option>
                </select>
              </label>
              <label className="text-xs text-m-text-muted flex items-center gap-1" title="Keep this dashboard at the top of your list">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={function (e) {
                    setPinned(e.target.checked);
                  }}
                />
                Pin to top of list
              </label>
              <button type="button" onClick={save} disabled={saving} className={builderPrimaryBtn + " text-xs min-h-9 py-1.5"}>
                {saving ? "Saving…" : "Save"}
              </button>
            </>
          ) : null}
        </div>
      </div>

      {error ? <BuilderError message={error} /> : null}
      {!isPickOneTenantError(error) && anyWidgetPickOne(resolved) ? (
        <div className="mb-6">
          <PickOneTenantNotice />
        </div>
      ) : null}
      <p className="text-[11px] text-m-text-muted mb-4">
        {resolving ? "Refreshing live numbers…" : status || "Layout is saved · numbers refresh when you open this dashboard"}
        {" · "}Year / month / salesman / branch in the sidebar apply to every card
      </p>

      <div className={canEdit ? "grid xl:grid-cols-[220px_minmax(0,1fr)_280px] gap-4 items-start" : ""}>
        {canEdit ? (
          <aside className="bg-m-card border border-m-border rounded-lg p-3 space-y-4">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Cards</p>
              {layout.widgets.map(function (widget) {
                return (
                  <div
                    key={widget.id}
                    className={
                      "flex items-center gap-1 px-2 py-1 rounded text-xs mb-1 " +
                      (selectedId === widget.id ? "bg-m-dark text-white" : "text-m-text")
                    }
                  >
                    <button
                      type="button"
                      className="flex-1 text-left truncate"
                      onClick={function () {
                        setSelectedId(widget.id);
                      }}
                    >
                      {WIDGET_LABEL[widget.type] || widget.type}
                      {widget.title ? " · " + widget.title : ""}
                    </button>
                    <button type="button" onClick={function () { moveWidget(widget.id, -1); }} title="Up">
                      ↑
                    </button>
                    <button type="button" onClick={function () { moveWidget(widget.id, 1); }} title="Down">
                      ↓
                    </button>
                    <button type="button" onClick={function () { removeWidget(widget.id); }} title="Remove">
                      ×
                    </button>
                  </div>
                );
              })}
              {layout.widgets.length === 0 ? (
                <p className="text-[11px] text-m-text-muted leading-relaxed">No cards yet. Add one below — KPI, chart, and table come with live numbers.</p>
              ) : null}
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Add a card</p>
              <div className="flex flex-wrap gap-1">
                {(["kpi", "chart", "table", "text", "ask"] as const).map(function (type) {
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={function () {
                        addWidget(type);
                      }}
                      className="px-2 py-1 rounded border border-m-border text-[11px] text-m-text hover:border-m-accent"
                    >
                      {WIDGET_LABEL[type]}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        ) : null}

        <div className="min-w-0">
          {layout.widgets.length === 0 ? (
            <BuilderEmpty
              title="This dashboard is empty"
              body={
                canEdit
                  ? "Add a KPI strip, chart, table, note, or Ask Mike card. Then Save. Sidebar filters apply to every card."
                  : "This dashboard has no cards yet."
              }
              action={
                canEdit ? (
                  <div className="flex flex-wrap gap-2">
                    {(["kpi", "chart", "table", "text", "ask"] as const).map(function (type) {
                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={function () {
                            addWidget(type);
                          }}
                          className={builderSecondaryBtn}
                        >
                          {WIDGET_LABEL[type]}
                        </button>
                      );
                    })}
                  </div>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-12 gap-3">
              {layout.widgets.map(function (widget) {
                return (
                  <DashboardWidgetCard
                    key={widget.id}
                    widget={widget}
                    resolved={resolved[widget.id]}
                    layout={layout}
                    dashboardName={name}
                    canAskMike={canAskMike}
                    selected={selectedId === widget.id}
                    onSelect={
                      canEdit
                        ? function () {
                            setSelectedId(widget.id);
                          }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          )}
        </div>

        {canEdit ? (
          <aside className="bg-m-card border border-m-border rounded-lg p-3 space-y-4">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-m-accent font-semibold">Ask Mike</p>
              <p className="text-xs text-m-text-muted mt-1 mb-2 leading-relaxed">
                Summarize this dashboard, or save a prompt here to rerun later from Ask Mike.
              </p>
              {canAskMike ? (
                <>
                  <input
                    value={askDraftName}
                    onChange={function (e) {
                      setAskDraftName(e.target.value);
                    }}
                    placeholder="Prompt name"
                    className="w-full bg-m-dark border border-m-border rounded px-2 py-1.5 text-xs text-white mb-2"
                  />
                  <textarea
                    value={askDraft}
                    onChange={function (e) {
                      setAskDraft(e.target.value);
                    }}
                    rows={3}
                    placeholder="e.g. What needs attention on this dashboard?"
                    className="w-full bg-m-dark border border-m-border rounded px-2 py-1.5 text-xs text-white mb-2"
                  />
                  <button
                    type="button"
                    onClick={saveAskLink}
                    disabled={askSaving || !askDraft.trim()}
                    className="w-full py-1.5 rounded bg-m-accent text-m-on-accent text-xs font-medium disabled:opacity-50"
                  >
                    {askSaving ? "Saving…" : "Save prompt and link it here"}
                  </button>
                </>
              ) : (
                <p className="text-xs text-m-text-muted">Ask Mike is not available for this user, so prompts cannot be attached or launched.</p>
              )}
              {layout.askLinks.length ? (
                <ul className="mt-3 space-y-2">
                  {layout.askLinks.map(function (link: DashboardAskLink) {
                    return (
                      <li key={link.id} className="border border-m-border rounded p-2">
                        <p className="text-xs text-white font-medium">{link.name}</p>
                        <p className="text-[11px] text-m-text-muted line-clamp-2 mt-0.5">{link.prompt}</p>
                        <div className="flex gap-2 mt-2">
                          {canAskMike ? (
                            <button
                              type="button"
                              onClick={function () {
                                openAskMike(link.prompt, { predict: link.mode === "Predict" });
                              }}
                              className="text-[11px] text-m-accent hover:text-white"
                            >
                              Run
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={function () {
                              removeAskLink(link.id);
                            }}
                            className="text-[11px] text-m-text-muted hover:text-red-300"
                          >
                            Unlink
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>

            {selected ? (
              <div>
                <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Selected card</p>
                <label className="block text-[11px] text-m-text-muted mb-1">Title</label>
                <input
                  value={selected.title || ""}
                  onChange={function (e) {
                    patchWidget(selected.id, { title: e.target.value });
                  }}
                  placeholder="Card title"
                  className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white mb-2"
                />
                <label className="block text-[11px] text-m-text-muted mb-1">Card width</label>
                <select
                  value={selected.w}
                  onChange={function (e) {
                    patchWidget(selected.id, { w: normalizeWidth(e.target.value) });
                  }}
                  className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white mb-2"
                >
                  <option value={3}>Quarter</option>
                  <option value={4}>Third</option>
                  <option value={6}>Half</option>
                  <option value={12}>Full</option>
                </select>
                {selected.type === "text" ? (
                  <textarea
                    value={selected.text || ""}
                    onChange={function (e) {
                      patchWidget(selected.id, { text: e.target.value });
                    }}
                    rows={4}
                    placeholder="Write a note for this card"
                    className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white mt-2"
                  />
                ) : null}
                {selected.type === "ask" ? (
                  <>
                    <textarea
                      value={selected.askPrompt || ""}
                      onChange={function (e) {
                        patchWidget(selected.id, { askPrompt: e.target.value });
                      }}
                      rows={4}
                      placeholder="What should Ask Mike do from this card?"
                      className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white mt-2"
                    />
                    <label className="block text-[11px] text-m-text-muted mt-2 mb-1">Ask mode</label>
                    <select
                      value={selected.askMode === "Predict" ? "Predict" : "normal"}
                      onChange={function (e) {
                        patchWidget(selected.id, {
                          askMode: e.target.value === "Predict" ? "Predict" : "normal",
                        });
                      }}
                      className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white"
                    >
                      <option value="normal">Ask</option>
                      <option value="Predict">Predict</option>
                    </select>
                  </>
                ) : null}
                {selected.tool ? (
                  <p className="mt-2 text-[11px] text-m-accent">Uses live {toolLabel(selected.tool)} numbers</p>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-m-text-muted">Click a card to rename it or change its width. Save when you are done.</p>
            )}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
