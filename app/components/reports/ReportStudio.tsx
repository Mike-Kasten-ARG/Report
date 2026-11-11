"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newId } from "../../lib/reports/ids";
import { markReportOpened } from "../../lib/reports/lastOpened";
import { isDraftDoc, normalizeDoc } from "../../lib/reports/normalize";
import { exportPageCountLabel, type LaidOutPage } from "../../lib/reports/layout";
import type { ReportBlock, ReportDoc, SavedReport } from "../../lib/reports/types";
import { BuilderError, BuilderLoading, builderPrimaryBtn, builderSecondaryBtn, toolLabel } from "../builder/chrome";
import DataStaleBadge from "../DataStaleBadge";
import ReportCanvas from "./ReportCanvas";
import ReportSchedulePanel from "./ReportSchedulePanel";

const ASSIST_CHIPS = [
  "add YTD sales vs LY by branch",
  "AR aging table for top overdue",
  "Morning Brief exceptions",
  "Purchasing open book",
  "Sales scorecard grade",
];

const BLOCK_LABEL: Record<string, string> = {
  kpi: "KPI strip",
  chart: "Chart",
  table: "Data table",
  narrative: "Ask Mike narrative",
  scorecard: "Scorecard grade",
  image: "Logo / image",
  spacer: "Spacer",
  divider: "Divider",
  text: "Text",
};

function filterQuery(search: URLSearchParams) {
  const params = new URLSearchParams();
  ["year", "month", "salesman", "branch"].forEach(function (key) {
    const value = search.get(key);
    if (value && value !== "all") params.set(key, value);
  });
  return params.toString();
}

function blankBlock(type: ReportBlock["type"]): ReportBlock {
  const block: ReportBlock = { id: newId(), type: type };
  if (type === "text") block.bind = { text: "Notes" };
  if (type === "spacer") block.bind = { height: 16 };
  if (type === "image") block.bind = { src: "/ask-mike-bi-logo.png", height: 48 };
  if (type === "divider") block.bind = {};
  return block;
}

export default function ReportStudio({ id, mode }: { id: string; mode: "edit" | "preview" }) {
  const router = useRouter();
  const search = useSearchParams();
  const qs = useMemo(function () {
    return filterQuery(search);
  }, [search]);
  const [report, setReport] = useState<SavedReport | null>(null);
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const [pages, setPages] = useState<LaidOutPage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [assistQ, setAssistQ] = useState("");
  const [assistBusy, setAssistBusy] = useState(false);
  const [proposal, setProposal] = useState<{ rationale: string; blocks: ReportBlock[] } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [saveState, setSaveState] = useState<"clean" | "dirty" | "saving" | "saved" | "error">("clean");
  const dirtyRef = useRef(false);
  const skipAutosave = useRef(true);

  const load = useCallback(
    async function () {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/reports/" + id);
        const data = await res.json();
        if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Failed to load");
        setReport(data.report);
        setDoc(normalizeDoc(data.report.doc));
        setName(data.report.name);
        setShared(!!data.report.shared);
        dirtyRef.current = false;
        skipAutosave.current = true;
        setSaveState("clean");
        markReportOpened(id);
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

  const refreshPreview = useCallback(
    async function (nextDoc: ReportDoc) {
      setResolving(true);
      try {
        const res = await fetch("/api/reports/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            doc: nextDoc,
            year: search.get("year") || "all",
            month: search.get("month") || "all",
            salesman: search.get("salesman") || "all",
            branch: search.get("branch") || "all",
          }),
        });
        const data = await res.json();
        if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Preview failed");
        setPages(Array.isArray(data.pages) ? data.pages : []);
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
      if (!doc) return;
      refreshPreview(doc);
    },
    [doc, refreshPreview]
  );

  const draftPreview = doc ? isDraftDoc(doc) : true;
  const emptyLeave = !!(report && report.mine && draftPreview);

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

  useEffect(
    function () {
      if (!report || !report.mine || mode === "preview") return;
      if (skipAutosave.current || !dirtyRef.current || !doc) return;
      const timer = window.setTimeout(function () {
        void save({ silent: true });
      }, 1400);
      return function () {
        window.clearTimeout(timer);
      };
    },
    [doc, name, shared, report, mode]
  );

  function markDirty() {
    dirtyRef.current = true;
    skipAutosave.current = false;
    setSaveState("dirty");
  }

  function patchDoc(next: ReportDoc) {
    markDirty();
    setDoc(next);
  }

  function currentPage() {
    if (!doc) return null;
    return doc.pages[pageIndex] || doc.pages[0];
  }

  function updateCurrentBlocks(blocks: ReportBlock[]) {
    if (!doc) return;
    const pagesNext = doc.pages.slice();
    const idx = pagesNext[pageIndex] ? pageIndex : 0;
    pagesNext[idx] = { id: pagesNext[idx].id, blocks: blocks };
    patchDoc(Object.assign({}, doc, { pages: pagesNext }));
  }

  async function save(opts?: { silent?: boolean }) {
    if (!doc || !report || !report.mine) return;
    setSaving(true);
    setSaveState("saving");
    if (!opts || !opts.silent) setError(null);
    try {
      const res = await fetch("/api/reports/" + id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name, doc: doc, shared: shared }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Save failed");
      setReport(data.report);
      setShared(!!data.report.shared);
      dirtyRef.current = false;
      setSaveState("saved");
      setStatus(opts && opts.silent ? "Autosaved" : "Saved");
    } catch (e: any) {
      setSaveState("error");
      if (!opts || !opts.silent) setError(e && e.message ? e.message : "Save failed");
      else setStatus("Autosave failed — use Save");
    } finally {
      setSaving(false);
    }
  }

  async function copyMine() {
    if (copying) return;
    setCopying(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ copyFromId: id, name: name + " (copy)" }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Copy failed");
      router.push("/mikes-report-builder/" + data.report.id + (qs ? "?" + qs : ""));
    } catch (e: any) {
      setError(e && e.message ? e.message : "Copy failed");
      setCopying(false);
    }
  }

  async function exportFile(format: "pdf" | "csv") {
    if (report && report.mine && format === "pdf") await save();
    const href = "/api/reports/" + id + "/export?format=" + format + (qs ? "&" + qs : "");
    window.location.href = href;
  }

  async function runLive() {
    if (!doc) return;
    setStatus("Refreshing live numbers…");
    await refreshPreview(doc);
  }

  async function ask(question?: string) {
    const text = String(question || assistQ).trim();
    if (!text || assistBusy) return;
    setAssistQ("");
    setAssistBusy(true);
    setProposal(null);
    setError(null);
    try {
      const res = await fetch("/api/reports/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          year: search.get("year") || "all",
          month: search.get("month") || "all",
          salesman: search.get("salesman") || "all",
          branch: search.get("branch") || "all",
        }),
      });
      const data = await res.json();
      if (!res.ok || (data && data.error)) throw new Error((data && data.error) || "Ask Mike failed");
      setProposal(data.proposal);
    } catch (e: any) {
      setError(e && e.message ? e.message : "Ask Mike failed");
    } finally {
      setAssistBusy(false);
    }
  }

  function acceptProposal() {
    if (!proposal || !doc) return;
    const page = currentPage();
    if (!page) return;
    updateCurrentBlocks(page.blocks.concat(proposal.blocks));
    setProposal(null);
    setStatus("Added Mike’s blocks — Save when you are happy with the page");
  }

  function moveBlock(blockId: string, dir: -1 | 1) {
    const page = currentPage();
    if (!page) return;
    const idx = page.blocks.findIndex(function (b) {
      return b.id === blockId;
    });
    const next = idx + dir;
    if (idx < 0 || next < 0 || next >= page.blocks.length) return;
    const blocks = page.blocks.slice();
    const tmp = blocks[idx];
    blocks[idx] = blocks[next];
    blocks[next] = tmp;
    updateCurrentBlocks(blocks);
  }

  function removeBlock(blockId: string) {
    const page = currentPage();
    if (!page) return;
    updateCurrentBlocks(
      page.blocks.filter(function (b) {
        return b.id !== blockId;
      })
    );
    if (selectedId === blockId) setSelectedId(null);
  }

  function addPage() {
    if (!doc) return;
    patchDoc(Object.assign({}, doc, { pages: doc.pages.concat([{ id: newId(), blocks: [] }]) }));
    setPageIndex(doc.pages.length);
  }

  const selected = useMemo(
    function () {
      const page = currentPage();
      if (!page || !selectedId) return null;
      for (let i = 0; i < page.blocks.length; i++) {
        if (page.blocks[i].id === selectedId) return page.blocks[i];
      }
      return null;
    },
    [doc, pageIndex, selectedId]
  );

  if (loading) {
    return <BuilderLoading label="Opening report…" />;
  }
  if (!doc || !report) {
    return (
      <div className="max-w-xl">
        <BuilderError message={error || "Report not found"} />
        <Link href="/mikes-report-builder" className="text-m-accent text-sm inline-block">
          ← Back to Report Builder
        </Link>
      </div>
    );
  }

  const listHref = "/mikes-report-builder" + (qs ? "?" + qs : "");
  const editHref = "/mikes-report-builder/" + id + (qs ? "?" + qs : "");
  const previewHref = "/mikes-report-builder/" + id + "/preview" + (qs ? "?" + qs : "");
  const isPreview = mode === "preview";
  const mine = !!report.mine;
  const canEdit = mine && !isPreview;

  const pageBlocks = currentPage()?.blocks || [];
  const pageIsEmpty = pageBlocks.length === 0;
  const draft = isDraftDoc(doc);

  function confirmLeave() {
    if (!emptyLeave) return true;
    return window.confirm(
      "This report is still empty. Leave anyway? Archive it from the list if you do not need another Untitled report."
    );
  }

  return (
    <div className={isPreview ? "" : "xl:-mx-2"}>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
        <div className="min-w-0 flex-1">
          <Link
            href={listHref}
            className="text-xs text-m-text-muted hover:text-white"
            onClick={function (e) {
              if (!confirmLeave()) e.preventDefault();
            }}
          >
            ← Back to Report Builder
          </Link>
          <div className="flex items-center gap-2 mt-1">
            <input
              value={name}
              readOnly={!mine}
              aria-label="Report name"
              onChange={function (e) {
                if (!mine) return;
                markDirty();
                setName(e.target.value);
              }}
              className="w-full min-w-[200px] bg-transparent border-b border-m-border text-white text-lg font-semibold focus:outline-none focus:border-m-accent read-only:text-m-text"
              placeholder="Report name"
            />
            {draft ? (
              <span className="text-[10px] uppercase tracking-wide text-amber-300 shrink-0">Draft</span>
            ) : null}
            <DataStaleBadge />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] text-m-text-muted">
            Paper
            <select
              value={doc.pageSize}
              disabled={!mine}
              onChange={function (e) {
                if (!mine) return;
                patchDoc(Object.assign({}, doc, { pageSize: e.target.value === "a4" ? "a4" : "letter" }));
              }}
              className="ml-1 bg-m-card border border-m-border rounded px-2 py-1.5 text-xs text-white disabled:opacity-60"
            >
              <option value="letter">Letter</option>
              <option value="a4">A4</option>
            </select>
          </label>
          <label className="text-[11px] text-m-text-muted">
            Layout
            <select
              value={doc.orientation}
              disabled={!mine}
              onChange={function (e) {
                if (!mine) return;
                patchDoc(Object.assign({}, doc, { orientation: e.target.value === "landscape" ? "landscape" : "portrait" }));
              }}
              className="ml-1 bg-m-card border border-m-border rounded px-2 py-1.5 text-xs text-white disabled:opacity-60"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>
          {mine ? (
            <label className="flex items-center gap-1.5 text-[11px] text-m-text-muted">
              <input
                type="checkbox"
                checked={shared}
                onChange={function (e) {
                  markDirty();
                  setShared(e.target.checked);
                }}
              />
              Share with tenant
            </label>
          ) : (
            <span className="text-[11px] text-m-text-muted">
              Shared by {report.ownerUsername || "another user"} · read only
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <button type="button" onClick={runLive} disabled={resolving} className={builderSecondaryBtn}>
          {resolving ? "Running…" : "Run live numbers"}
        </button>
        <Link href={isPreview ? editHref : previewHref} className={builderSecondaryBtn}>
          {isPreview ? (mine ? "Edit layout" : "Open") : "On screen preview"}
        </Link>
        {mine ? (
          <>
          <button type="button" onClick={function () { void save(); }} disabled={saving} className={builderPrimaryBtn + " text-xs min-h-9 py-1.5"}>
            {saving ? "Saving…" : "Save"}
          </button>
          <span className="text-[11px] text-m-text-muted" aria-live="polite">
            {saveState === "dirty"
              ? "Unsaved"
              : saveState === "saving"
                ? "Saving…"
                : saveState === "saved"
                  ? status || "Saved"
                  : saveState === "error"
                    ? "Save failed"
                    : "All changes saved"}
          </span>
          </>
        ) : (
          <button type="button" onClick={copyMine} disabled={copying} className={builderPrimaryBtn + " text-xs min-h-9 py-1.5"}>
            {copying ? "Copying…" : "Copy to mine"}
          </button>
        )}
        <span data-testid="report-export-page-count" className="text-[11px] text-m-text-muted tabular-nums">
          {pages.length
            ? exportPageCountLabel(pages[0].pageCount || pages.length, doc.pageSize, doc.orientation)
            : resolving
              ? "Laying out…"
              : "0 pages"}
        </span>
        <button
          type="button"
          onClick={function () {
            exportFile("pdf");
          }}
          className={builderSecondaryBtn}
        >
          Export PDF
        </button>
        <button
          type="button"
          onClick={function () {
            exportFile("csv");
          }}
          className={builderSecondaryBtn}
        >
          Export CSV
        </button>
      </div>
      {error ? <BuilderError message={error} /> : null}
      <p className="text-[11px] text-m-text-muted mb-4">
        {resolving ? "Refreshing live numbers…" : status || (draft ? "Draft — add a block or ask Mike, then stay for autosave" : "Layout is saved · numbers refresh on open or Run live")}
        {" · "}Year / month / salesman / branch in the sidebar apply to every block
        {mine ? (shared ? " · visible to this tenant (opt-in)" : " · private to you") : ""}
      </p>
      {!mine ? (
        <div className="mb-4 bg-m-card border border-m-border rounded-lg p-3 text-sm text-m-text-muted">
          This is someone else&apos;s shared report. Copy it to edit and save as your own.
        </div>
      ) : null}
      {canEdit && pageIsEmpty ? (
        <div className="mb-4 bg-m-card border border-m-accent/40 rounded-lg p-3 text-sm text-m-text-muted">
          This page is empty.{" "}
          <strong className="text-white font-medium">Ask Mike</strong> on the right what to add, or drop in a block on
          the left. Then <strong className="text-white font-medium">Save</strong>.
        </div>
      ) : null}

      <div className={isPreview || !canEdit ? "" : "grid xl:grid-cols-[240px_minmax(0,1fr)_300px] gap-4 items-start"}>
        {canEdit ? (
          <aside className="bg-m-card border border-m-border rounded-lg p-3 space-y-4">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Pages</p>
              {doc.pages.map(function (page, idx) {
                return (
                  <button
                    key={page.id}
                    type="button"
                    onClick={function () {
                      setPageIndex(idx);
                    }}
                    className={
                      "w-full text-left px-2 py-1.5 rounded text-xs mb-1 " +
                      (idx === pageIndex ? "bg-m-accent text-m-on-accent" : "text-m-text hover:bg-m-dark")
                    }
                  >
                    Page {idx + 1} · {page.blocks.length} blocks
                  </button>
                );
              })}
              <button type="button" onClick={addPage} className="text-[11px] text-m-accent mt-1">
                + Add page
              </button>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Blocks on this page</p>
              {pageIsEmpty ? (
                <p className="text-[11px] text-m-text-muted mb-2 leading-relaxed">
                  Nothing on this page yet. Add a block below, or ask Mike on the right.
                </p>
              ) : null}
              {pageBlocks.map(function (block) {
                return (
                  <div
                    key={block.id}
                    className={
                      "flex items-center gap-1 px-2 py-1 rounded text-xs mb-1 " +
                      (selectedId === block.id ? "bg-m-dark text-white" : "text-m-text")
                    }
                  >
                    <button
                      type="button"
                      className="flex-1 text-left truncate"
                      onClick={function () {
                        setSelectedId(block.id);
                      }}
                    >
                      {BLOCK_LABEL[block.type] || block.type}
                      {block.title ? " · " + block.title : ""}
                    </button>
                    <button type="button" onClick={function () { moveBlock(block.id, -1); }} title="Up">
                      ↑
                    </button>
                    <button type="button" onClick={function () { moveBlock(block.id, 1); }} title="Down">
                      ↓
                    </button>
                    <button type="button" onClick={function () { removeBlock(block.id); }} title="Remove">
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Add a block</p>
              <p className="text-[11px] text-m-text-muted mb-2">
                Text, divider, spacer, and logo work immediately. KPI / table / chart / narrative work best from a
                template or Ask Mike.
              </p>
              <div className="flex flex-wrap gap-1">
                {(["kpi", "table", "chart", "narrative", "scorecard", "text", "divider", "spacer", "image"] as const).map(
                  function (type) {
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={function () {
                          const page = currentPage();
                          if (!page) return;
                          updateCurrentBlocks(page.blocks.concat([blankBlock(type)]));
                        }}
                        className="px-2 py-1 rounded border border-m-border text-[11px] text-m-text hover:border-m-accent"
                      >
                        {BLOCK_LABEL[type]}
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          </aside>
        ) : null}

        <div className="w-full min-w-0 max-w-full overflow-hidden rounded-lg bg-[#2a241c] border border-m-border px-3 py-4 min-h-[70vh]">
          <ReportCanvas
            pages={pages}
            fit
            loading={resolving}
            pageSize={doc.pageSize}
            orientation={doc.orientation}
          />
        </div>

        {canEdit ? (
          <aside className="bg-m-card border border-m-border rounded-lg p-3 space-y-4">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-m-accent font-semibold">Ask Mike</p>
              <p className="text-xs text-m-text-muted mt-1 mb-2 leading-relaxed">
                Tell Mike what this page should show. He suggests blocks from your live dashboards — Accept to place
                them here, then Save.
              </p>
              <div className="flex flex-wrap gap-1 mb-2">
                {ASSIST_CHIPS.map(function (chip) {
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={function () {
                        ask(chip);
                      }}
                      className="px-2 py-0.5 rounded border border-m-border text-[10px] text-m-text-muted hover:text-white"
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
              <textarea
                value={assistQ}
                onChange={function (e) {
                  setAssistQ(e.target.value);
                }}
                rows={3}
                placeholder="e.g. add YTD sales vs last year by branch"
                className="w-full bg-m-dark border border-m-border rounded px-2 py-1.5 text-xs text-white mb-2"
              />
              <button
                type="button"
                onClick={function () {
                  ask();
                }}
                disabled={assistBusy}
                className="w-full py-1.5 rounded bg-m-accent text-m-on-accent text-xs font-medium disabled:opacity-50"
              >
                {assistBusy ? "Mike is proposing…" : "Ask Mike to add this"}
              </button>
            </div>
            {proposal ? (
              <div className="border border-m-accent/40 rounded p-2">
                <p className="text-xs text-white whitespace-pre-wrap">{proposal.rationale}</p>
                <ul className="mt-2 text-[11px] text-m-text-muted list-disc pl-4">
                  {proposal.blocks.map(function (block) {
                    return (
                      <li key={block.id}>
                        {BLOCK_LABEL[block.type] || block.type}
                        {block.title ? " — " + block.title : ""}
                        {block.tool ? " · " + block.tool : ""}
                      </li>
                    );
                  })}
                </ul>
                <div className="flex gap-2 mt-3">
                  <button
                    type="button"
                    onClick={acceptProposal}
                    className="flex-1 py-1 rounded bg-m-accent text-m-on-accent text-xs"
                  >
                    Accept onto page
                  </button>
                  <button
                    type="button"
                    onClick={function () {
                      setProposal(null);
                    }}
                    className="flex-1 py-1 rounded border border-m-border text-xs text-white"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ) : null}

            {selected ? (
              <div>
                <p className="text-[11px] uppercase tracking-wide text-m-text-muted mb-2">Selected block</p>
                <label className="block text-[11px] text-m-text-muted mb-1">Title</label>
                <input
                  value={selected.title || ""}
                  onChange={function (e) {
                    const page = currentPage();
                    if (!page) return;
                    updateCurrentBlocks(
                      page.blocks.map(function (b) {
                        if (b.id !== selected.id) return b;
                        return Object.assign({}, b, { title: e.target.value });
                      })
                    );
                  }}
                  className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white mb-2"
                  placeholder="Block title"
                />
                <p className="text-[11px] text-m-text-muted">
                  {BLOCK_LABEL[selected.type]}
                  {selected.tool ? " · live " + toolLabel(selected.tool) + " numbers" : " · no live numbers yet"}
                </p>
                {selected.type === "text" ? (
                  <textarea
                    value={(selected.bind && selected.bind.text) || ""}
                    onChange={function (e) {
                      const page = currentPage();
                      if (!page) return;
                      updateCurrentBlocks(
                        page.blocks.map(function (b) {
                          if (b.id !== selected.id) return b;
                          return Object.assign({}, b, { bind: Object.assign({}, b.bind || {}, { text: e.target.value }) });
                        })
                      );
                    }}
                    rows={4}
                    className="w-full bg-m-dark border border-m-border rounded px-2 py-1 text-xs text-white mt-2"
                  />
                ) : null}
                {selected.tool ? (
                  <p className="mt-2 text-[11px] text-m-accent">Uses live {toolLabel(selected.tool)} numbers</p>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-m-text-muted">
                Click a block on the left to rename it, or ask Mike to propose a section.
              </p>
            )}
            <details className="border-t border-m-border pt-3">
              <summary className="cursor-pointer text-sm font-medium text-white">Schedule delivery</summary>
              <div className="mt-3">
                <ReportSchedulePanel reportId={id} canEdit={mine} />
              </div>
            </details>
          </aside>
        ) : null}
      </div>
      {mine && !canEdit ? (
        <details className="mt-4 max-w-xl bg-m-card border border-m-border rounded-lg p-3">
          <summary className="cursor-pointer text-sm font-medium text-white">Schedule delivery</summary>
          <div className="mt-3">
            <ReportSchedulePanel reportId={id} canEdit={mine} />
          </div>
        </details>
      ) : null}
    </div>
  );
}
