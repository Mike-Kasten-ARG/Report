"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { compareLastOpened } from "../../lib/reports/lastOpened";
import type { ReportListItem, ReportTemplateMeta } from "../../lib/reports/types";
import {
  BuilderEmpty,
  BuilderError,
  BuilderLoading,
  BuilderSteps,
  BuilderTemplateSkeleton,
  builderPrimaryBtn,
  toolListLabel,
} from "../builder/chrome";
import DataStaleBadge from "../DataStaleBadge";
import ReportThumb from "./ReportThumb";

function timeLabel(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function sortOpened(rows: ReportListItem[]) {
  return rows.slice().sort(function (a, b) {
    return compareLastOpened(a.id, a.updatedAt, b.id, b.updatedAt);
  });
}

export default function ReportList() {
  const router = useRouter();
  const search = useSearchParams();
  const [reports, setReports] = useState<ReportListItem[]>([]);
  const [templates, setTemplates] = useState<ReportTemplateMeta[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const mineAll = useMemo(
    function () {
      return reports.filter(function (row) {
        return row.mine;
      });
    },
    [reports]
  );
  const mine = useMemo(
    function () {
      return sortOpened(
        mineAll.filter(function (row) {
          return !row.archived;
        })
      );
    },
    [mineAll]
  );
  const archived = useMemo(
    function () {
      return sortOpened(
        mineAll.filter(function (row) {
          return row.archived;
        })
      );
    },
    [mineAll]
  );
  const shared = useMemo(
    function () {
      return sortOpened(
        reports.filter(function (row) {
          return !row.mine && !row.archived;
        })
      );
    },
    [reports]
  );

  const copiesByTemplate = useMemo(
    function () {
      const map: Record<string, ReportListItem[]> = {};
      for (let i = 0; i < mine.length; i++) {
        const id = mine[i].templateId;
        if (!id) continue;
        if (!map[id]) map[id] = [];
        map[id].push(mine[i]);
      }
      return map;
    },
    [mine]
  );

  const emptyUntitled = useMemo(
    function () {
      for (let i = 0; i < mine.length; i++) {
        if (mine[i].draft && /^untitled report(?: \(\d+\))?$/i.test(mine[i].name)) return mine[i];
      }
      return null;
    },
    [mine]
  );

  const loadList = useCallback(function () {
    setLoading(true);
    setError(null);
    fetch("/api/reports?archived=1")
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        if (data && data.error) setError(data.error);
        else {
          setReports(Array.isArray(data.reports) ? data.reports : []);
          setTemplates(Array.isArray(data.templates) ? data.templates : []);
        }
        setLoading(false);
      })
      .catch(function (e) {
        setError(e && e.message ? e.message : "Failed to load reports");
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
    return "/mikes-report-builder/" + id + (search.toString() ? "?" + search.toString() : "");
  }

  async function createFrom(opts: {
    templateId?: string;
    copyFromId?: string;
    name?: string;
    key: string;
    reuseEmpty?: boolean;
  }) {
    if (creating) return;
    setCreating(opts.key);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: opts.templateId || undefined,
          copyFromId: opts.copyFromId || undefined,
          name: opts.name,
          reuseEmpty: opts.reuseEmpty !== false,
        }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Create failed");
      const qs = search.toString();
      router.push("/mikes-report-builder/" + data.report.id + (qs ? "?" + qs : ""));
    } catch (e: any) {
      setError(e && e.message ? e.message : "Create failed");
      setCreating(null);
    }
  }

  async function archive(id: string, name: string) {
    if (!window.confirm("Archive “" + name + "”? You can restore it later.")) return;
    try {
      const res = await fetch("/api/reports/" + id, { method: "DELETE" });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) throw new Error(data.error || "Archive failed");
      setReports(
        reports.map(function (row) {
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
      const res = await fetch("/api/reports/" + id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: false }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Restore failed");
      setReports(
        reports.map(function (row) {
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
      const res = await fetch("/api/reports/" + id + "?permanent=1", { method: "DELETE" });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) throw new Error(data.error || "Delete failed");
      setReports(
        reports.filter(function (row) {
          return row.id !== id;
        })
      );
    } catch (e: any) {
      setError(e && e.message ? e.message : "Delete failed");
    }
  }

  function renderTable(rows: ReportListItem[], kind: "mine" | "shared" | "archived") {
    return (
      <div className="bg-m-card border border-m-border rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-m-border text-left text-[11px] uppercase tracking-wide text-m-text-muted">
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Pages</th>
              <th className="px-4 py-2 font-medium">{kind === "shared" ? "Owner" : "Who can see it"}</th>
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
                      <ReportThumb blockTypes={row.blockTypes || []} draft={row.draft} archived={row.archived} />
                      <div className="min-w-0">
                        <Link href={rowHref(row.id)} className="text-white font-medium hover:text-m-accent">
                          {row.name}
                        </Link>
                        {row.draft ? (
                          <span className="ml-2 text-[10px] uppercase tracking-wide text-amber-300">Draft</span>
                        ) : null}
                        {row.emailEnabled ? (
                          <span className="ml-2 text-[10px] uppercase tracking-wide text-m-accent">Email on</span>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-m-text-muted">
                    {row.pageCount} · {row.blockCount} blocks
                  </td>
                  <td className="px-4 py-3 text-m-text-muted">
                    {kind === "shared"
                      ? row.ownerUsername || "Another user"
                      : row.shared
                        ? "Shared with tenant"
                        : "Only you"}
                  </td>
                  <td className="px-4 py-3 text-m-text-muted">{timeLabel(row.updatedAt)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Link
                      href={
                        "/mikes-report-builder/" +
                        row.id +
                        "/preview" +
                        (search.toString() ? "?" + search.toString() : "")
                      }
                      className="text-xs text-m-accent hover:text-white mr-3"
                    >
                      On screen preview
                    </Link>
                    {kind === "shared" ? (
                      <button
                        type="button"
                        onClick={function () {
                          createFrom({
                            copyFromId: row.id,
                            name: row.name + " (copy)",
                            key: "copy-" + row.id,
                            reuseEmpty: false,
                          });
                        }}
                        disabled={!!creating}
                        className="text-xs text-m-accent hover:text-white disabled:opacity-50"
                      >
                        {creating === "copy-" + row.id ? "Copying…" : "Copy to mine"}
                      </button>
                    ) : kind === "archived" ? (
                      <>
                        <button
                          type="button"
                          onClick={function () {
                            restore(row.id);
                          }}
                          className="text-xs text-m-accent hover:text-white mr-3"
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={function () {
                            removePermanent(row.id, row.name);
                          }}
                          className="text-xs text-m-text-muted hover:text-red-300"
                        >
                          Delete forever
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={function () {
                          archive(row.id, row.name);
                        }}
                        className="text-xs text-m-text-muted hover:text-amber-200"
                      >
                        Archive
                      </button>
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

  const firstRun = !loading && mine.length === 0;
  const qs = search.toString() ? "?" + search.toString() : "";

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-m-text-muted font-semibold">Mike&apos;s Builder</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <h1 className="text-2xl font-bold text-white">Report Builder</h1>
            <DataStaleBadge />
          </div>
          <p className="text-sm text-m-text-muted mt-2 max-w-2xl leading-relaxed">
            Build a printable page from your live numbers. Start from a template (easiest), then save, preview, export
            PDF/CSV, or email it. Layout is saved; <strong className="text-white font-medium">metrics refresh</strong>{" "}
            each time you open or run the report. Reports stay private unless you share them.
          </p>
          <p className="text-xs text-m-text-muted mt-2">
            Need a live screen of cards instead?{" "}
            <Link href={"/mikes-builder/dashboards" + qs} className="text-m-accent hover:text-white">
              Open Dashboard Builder
            </Link>
          </p>
        </div>
        <button
          type="button"
          onClick={function () {
            if (emptyUntitled) {
              router.push(rowHref(emptyUntitled.id));
              return;
            }
            createFrom({ name: "Untitled report", key: "blank" });
          }}
          disabled={!!creating}
          className={builderPrimaryBtn}
        >
          {creating === "blank" ? "Opening…" : emptyUntitled ? "Resume blank draft" : "Start blank report"}
        </button>
      </div>

      {error ? <BuilderError message={error} onRetry={loadList} /> : null}

      {firstRun ? (
        <BuilderSteps
          steps={[
            {
              title: "Pick a starter",
              body: "Templates copy into a report only you can see. Blank is fine if you want to ask Mike what to add.",
            },
            {
              title: "Arrange the page",
              body: "Add, move, or remove blocks. Sidebar year/month/branch apply to every number on the page.",
            },
            {
              title: "Save, preview, send",
              body: "Save keeps the layout. On screen preview, export PDF/CSV, or email a schedule of fresh numbers.",
            },
          ]}
        />
      ) : null}

      <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-1">Starter templates</h2>
      <p className="text-xs text-m-text-muted mb-3">
        {firstRun
          ? "Best first step. Using a template creates your own private copy — you can edit it after."
          : "Tenant-wide read-only starters. A new copy gets a unique name so Executive one-pager / Sales flash do not pile up."}
      </p>
      {loading ? (
        <BuilderTemplateSkeleton />
      ) : (
        <div className="grid md:grid-cols-2 gap-3 mb-10">
          {templates.map(function (tpl) {
            const copies = copiesByTemplate[tpl.id] || [];
            const latest = copies[0];
            const draftCopy = copies.filter(function (row) { return row.draft; })[0];
            return (
              <div key={tpl.id} className="text-left bg-m-card border border-m-border rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <ReportThumb blockTypes={["kpi", "table", "narrative"]} />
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
        Your reports{!loading && mine.length ? " (" + mine.length + ")" : ""}
        <span className="normal-case tracking-normal font-normal text-m-text-muted ml-2">sorted by last opened</span>
      </h2>
      {loading ? (
        <BuilderLoading label="Loading reports…" />
      ) : mine.length === 0 ? (
        <BuilderEmpty
          title="No reports of your own yet"
          body="No saved reports of your own yet. Start from a template or a blank page — that copy is only visible to you."
          action={
            <button
              type="button"
              onClick={function () {
                createFrom({ name: "Untitled report", key: "blank" });
              }}
              disabled={!!creating}
              className={builderPrimaryBtn}
            >
              {creating === "blank" ? "Creating…" : "Start blank report"}
            </button>
          }
        />
      ) : (
        renderTable(mine, "mine")
      )}

      {!loading && shared.length > 0 ? (
        <div className="mt-10">
          <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-3">
            Shared with this tenant
          </h2>
          <p className="text-xs text-m-text-muted mb-3">Read-only. Copy one to edit it as your own report.</p>
          {renderTable(shared, "shared")}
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
