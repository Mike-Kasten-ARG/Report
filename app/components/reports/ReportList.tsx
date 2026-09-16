"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReportListItem, ReportTemplateMeta } from "../../lib/reports/types";

function timeLabel(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function ReportList() {
  const router = useRouter();
  const search = useSearchParams();
  const [reports, setReports] = useState<ReportListItem[]>([]);
  const [templates, setTemplates] = useState<ReportTemplateMeta[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState<string | null>(null);

  useEffect(function () {
    setLoading(true);
    fetch("/api/reports")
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

  async function createFrom(templateId?: string, name?: string) {
    const key = templateId || "blank";
    if (creating) return;
    setCreating(key);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: templateId || undefined, name: name }),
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

  async function remove(id: string, name: string) {
    if (!window.confirm("Delete “" + name + "”? This cannot be undone.")) return;
    try {
      const res = await fetch("/api/reports/" + id, { method: "DELETE" });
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

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-m-accent font-semibold">Ask Mike</p>
          <h1 className="text-2xl font-bold text-white mt-1">Mike&apos;s Report Builder</h1>
          <p className="text-sm text-m-text-muted mt-2 max-w-2xl">
            Design print-quality Letter/A4 pages from tenant dashboards. Mike proposes blocks; you accept, edit, and
            export a PDF that matches the canvas.
          </p>
        </div>
        <button
          type="button"
          onClick={function () {
            createFrom(undefined, "Untitled report");
          }}
          disabled={!!creating}
          className="px-4 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium disabled:opacity-50"
        >
          {creating === "blank" ? "Creating…" : "Blank report"}
        </button>
      </div>

      {error ? (
        <div className="mb-6 bg-red-900/20 border border-red-500/40 rounded-lg p-3 text-sm text-red-200">{error}</div>
      ) : null}

      <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-3">Starter templates</h2>
      <div className="grid md:grid-cols-2 gap-3 mb-10">
        {templates.map(function (tpl) {
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={function () {
                createFrom(tpl.id, tpl.name);
              }}
              disabled={!!creating}
              className="text-left bg-m-card border border-m-border rounded-lg p-4 hover:border-m-accent/60 disabled:opacity-50"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-white font-semibold">{tpl.name}</h3>
                <span className="text-[11px] text-m-accent">{creating === tpl.id ? "Creating…" : "Use →"}</span>
              </div>
              <p className="text-sm text-m-text-muted mt-2">{tpl.description}</p>
              <p className="text-[11px] text-m-text-muted mt-3">APIs: {tpl.tools.join(" · ")}</p>
            </button>
          );
        })}
      </div>

      <h2 className="text-xs uppercase tracking-wide text-m-text-muted font-semibold mb-3">Saved reports</h2>
      {loading ? (
        <p className="text-sm text-m-text-muted">Loading reports…</p>
      ) : reports.length === 0 ? (
        <div className="bg-m-card border border-m-border rounded-lg p-6 text-sm text-m-text-muted">
          No saved reports for this tenant yet. Start from a template or a blank page.
        </div>
      ) : (
        <div className="bg-m-card border border-m-border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border text-left text-[11px] uppercase tracking-wide text-m-text-muted">
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium">Pages</th>
                <th className="px-4 py-2 font-medium">Updated</th>
                <th className="px-4 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {reports.map(function (row) {
                const href = "/mikes-report-builder/" + row.id + (search.toString() ? "?" + search.toString() : "");
                return (
                  <tr key={row.id} className="border-b border-m-border/60 hover:bg-m-dark/40">
                    <td className="px-4 py-3">
                      <Link href={href} className="text-white font-medium hover:text-m-accent">
                        {row.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-m-text-muted">
                      {row.pageCount} · {row.blockCount} blocks
                    </td>
                    <td className="px-4 py-3 text-m-text-muted">{timeLabel(row.updatedAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={function () {
                          remove(row.id, row.name);
                        }}
                        className="text-xs text-m-text-muted hover:text-red-300"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
