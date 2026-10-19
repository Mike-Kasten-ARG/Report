"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { CardShell } from "./chrome";
import StatementChrome from "./StatementChrome";
import { UiError } from "./UiStates";
import { querySuffix, tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { COPY } from "../lib/copy/format";
import { useSelectedTenantId } from "../lib/useTenantScope";
import type { StatementLayoutDefinition, StatementLayoutKind } from "../lib/glStatementLayout";
import {
  defaultLayoutForKind,
  moveLayoutLine,
  moveLayoutSection,
  setLineHidden,
  setLineLabel,
  setLineSection,
  setSectionLabel,
  statementLayoutHref,
  statementLayoutTitle,
} from "../lib/glStatementLayout";

type SavedRow = {
  id: string;
  name: string;
  isActive: boolean;
  kind: StatementLayoutKind;
  definition: StatementLayoutDefinition;
  mapping?: { groups: Record<string, string>; accounts: Record<string, string> };
};

const KINDS: StatementLayoutKind[] = ["pl", "bs", "cf"];

export default function StatementBuilder({ initialKind }: { initialKind: StatementLayoutKind }) {
  const tenantId = useSelectedTenantId();
  const { data } = useSession();
  const [kind, setKind] = useState<StatementLayoutKind>(initialKind);
  const [layouts, setLayouts] = useState<SavedRow[]>([]);
  const [customer, setCustomer] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<StatementLayoutDefinition>(defaultLayoutForKind(initialKind));
  const [name, setName] = useState(defaultLayoutForKind(initialKind).name);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const customerLabel =
    loadedFor === tenantId ? customer || (!tenantId ? tenantLabelFromSession(data && data.user) : "") : "";
  function layoutHref(extra?: Record<string, string>) {
    return "/api/gl/statements/layout" + querySuffix(new URLSearchParams(extra || {}), tenantId);
  }

  useEffect(
    function () {
      setLoading(true);
      setError("");
      setNote("");
      setCustomer("");
      setLoadedFor(null);
      fetch(layoutHref({ kind: kind }))
        .then(function (res) {
          return res.json();
        })
        .then(function (body) {
          if (body && body.error) {
            setError(body.error);
            setLayouts([]);
            const fresh = defaultLayoutForKind(kind);
            setDraft(fresh);
            setName(fresh.name);
            setSelectedId("");
          } else {
            const rows = (body.layouts || []) as SavedRow[];
            setLayouts(rows);
            setCustomer((body.customer && body.customer.displayLabel) || "");
            setLoadedFor(tenantId);
            const active = body.active as SavedRow | null;
            if (active && active.definition) {
              setSelectedId(active.id);
              setDraft(active.definition);
              setName(active.name);
            } else {
              const fresh = defaultLayoutForKind(kind);
              setSelectedId("");
              setDraft(fresh);
              setName(fresh.name);
            }
          }
          setLoading(false);
        })
        .catch(function (err) {
          setError(err.message || "Failed to load layouts");
          setLoading(false);
        });
    },
    [kind, tenantId]
  );

  const sectionMap = useMemo(
    function () {
      const map: Record<string, typeof draft.lines> = {};
      for (let i = 0; i < draft.sections.length; i++) map[draft.sections[i].id] = [];
      for (let i = 0; i < draft.lines.length; i++) {
        const row = draft.lines[i];
        if (!map[row.sectionId]) map[row.sectionId] = [];
        map[row.sectionId].push(row);
      }
      return map;
    },
    [draft]
  );

  function loadRow(row: SavedRow) {
    setSelectedId(row.id);
    setDraft(row.definition);
    setName(row.name);
    setNote("");
    setError("");
  }

  function resetDefault() {
    const fresh = defaultLayoutForKind(kind);
    setSelectedId("");
    setDraft(fresh);
    setName(fresh.name);
    setNote("Reset to the Ask Mike default. Save to keep it for this customer.");
  }

  async function save(asNew: boolean) {
    setSaving(true);
    setError("");
    setNote("");
    try {
      const res = await fetch(layoutHref(), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: asNew ? null : selectedId || null,
          kind: kind,
          name: name,
          definition: Object.assign({}, draft, { name: name }),
          activate: true,
        }),
      });
      const body = await res.json();
      if (!res.ok || (body && body.error)) {
        setError((body && body.error) || "Save failed");
      } else {
        setSelectedId(body.id);
        setDraft(body.definition || draft);
        setName(body.name || name);
        setNote("Saved " + (body.name || "layout") + " for this customer.");
        const listed = await fetch(layoutHref({ kind: kind }));
        const next = await listed.json();
        if (next && next.layouts) setLayouts(next.layouts);
      }
    } catch (err: any) {
      setError(err.message || "Save failed");
    }
    setSaving(false);
  }

  async function activate(id: string) {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(layoutHref(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: id }),
      });
      const body = await res.json();
      if (!res.ok || (body && body.error)) setError((body && body.error) || "Activate failed");
      else {
        setNote("Activated " + (body.name || "layout") + " for this customer.");
        const listed = await fetch(layoutHref({ kind: kind }));
        const next = await listed.json();
        if (next && next.layouts) setLayouts(next.layouts);
        if (body.definition) {
          setSelectedId(body.id);
          setDraft(body.definition);
          setName(body.name);
        }
      }
    } catch (err: any) {
      setError(err.message || "Activate failed");
    }
    setSaving(false);
  }

  async function remove(id: string) {
    if (!id) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(layoutHref({ id: id }), { method: "DELETE" });
      const body = await res.json();
      if (!res.ok || (body && body.error)) setError((body && body.error) || "Delete failed");
      else {
        setNote("Deleted layout.");
        const listed = await fetch(layoutHref({ kind: kind }));
        const next = await listed.json();
        const rows = (next && next.layouts) || [];
        setLayouts(rows);
        if (next && next.active && next.active.definition) {
          setSelectedId(next.active.id);
          setDraft(next.active.definition);
          setName(next.active.name);
        } else {
          resetDefault();
        }
      }
    } catch (err: any) {
      setError(err.message || "Delete failed");
    }
    setSaving(false);
  }

  const previewHref =
    statementLayoutHref(kind) + (selectedId ? "?layout=" + encodeURIComponent(selectedId) : "");

  return (
    <StatementChrome
      title="Statement Builder"
      subtitle={
        (customerLabel ? "Layouts for " + customerLabel + ". " : "") +
        "Arrange rows and sections for this customer. Hidden lines still count in totals. Branch and consolidated filters are owned elsewhere."
      }
      actions={
        <div className="flex flex-wrap gap-2">
          {KINDS.map(function (row) {
            return (
              <Link
                key={row}
                href={"/gl-dash/statements/builder?kind=" + row}
                className={kind === row ? "ui-btn-primary" : "ui-btn"}
                onClick={function (e) {
                  e.preventDefault();
                  setKind(row);
                  const url = new URL(window.location.href);
                  url.searchParams.set("kind", row);
                  window.history.replaceState({}, "", url.pathname + "?" + url.searchParams.toString());
                }}
              >
                {statementLayoutTitle(row)}
              </Link>
            );
          })}
          <Link href={previewHref} className="ui-btn">
            {COPY.view} Statement
          </Link>
        </div>
      }
    >
      {error ? <div className="mb-4"><UiError error={error} /></div> : null}
      {note ? <p className="text-sm text-emerald-300 mb-4">{note}</p> : null}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-4 space-y-4">
          <CardShell kicker="This Customer" title="Saved Layouts">
            {loading ? (
              <p className="text-sm text-commentary">Loading saved layouts…</p>
            ) : layouts.length === 0 ? (
              <p className="text-sm text-commentary">
                No saved layouts yet. Start from the Ask Mike default, arrange the rows, then save. Layouts stay on this customer.
              </p>
            ) : (
              <ul className="space-y-2" data-testid="statement-layout-list">
                {layouts.map(function (row) {
                  const active = row.id === selectedId;
                  return (
                    <li
                      key={row.id}
                      className={
                        "rounded-lg border px-3 py-2 " +
                        (active ? "border-m-accent/60 bg-m-dark" : "border-m-border")
                      }
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          className="text-left text-sm text-white hover:underline"
                          onClick={function () {
                            loadRow(row);
                          }}
                        >
                          {row.name}
                        </button>
                        {row.isActive ? (
                          <span className="text-[10px] uppercase tracking-wide text-emerald-300">Active</span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap gap-2 mt-2">
                        <button type="button" className="ui-btn text-xs min-h-9 px-2 py-1" onClick={function () { loadRow(row); }}>
                          Load
                        </button>
                        {!row.isActive ? (
                          <button type="button" className="ui-btn text-xs min-h-9 px-2 py-1" disabled={saving} onClick={function () { activate(row.id); }}>
                            Activate
                          </button>
                        ) : null}
                        <button type="button" className="ui-btn text-xs min-h-9 px-2 py-1" disabled={saving} onClick={function () { remove(row.id); }}>
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-4 flex flex-col gap-2">
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
                Layout Name
                <input
                  value={name}
                  onChange={function (e) {
                    setName(e.target.value);
                  }}
                  className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="ui-btn-primary" disabled={saving} onClick={function () { save(false); }}>
                  {saving ? "Saving…" : COPY.save}
                </button>
                <button type="button" className="ui-btn" disabled={saving} onClick={function () { save(true); }}>
                  Save As New
                </button>
                <button type="button" className="ui-btn" onClick={resetDefault}>
                  Reset Default
                </button>
              </div>
            </div>
          </CardShell>
        </div>

        <div className="xl:col-span-8">
          <CardShell kicker={statementLayoutTitle(kind)} title="Arrange Rows">
            <p className="text-sm text-commentary mb-4">
              Reorder sections and lines, move a line to another section, or hide it from the printed statement.
              Mapping still owns which Inform group lands on a line.
            </p>
            <div className="space-y-4" data-testid="statement-builder-rows">
              {draft.sections.map(function (section, sectionIdx) {
                const rows = sectionMap[section.id] || [];
                return (
                  <section key={section.id} className="rounded-lg border border-m-border/70 bg-m-dark/40 p-3">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <input
                        aria-label={"Section " + section.label}
                        value={section.label}
                        onChange={function (e) {
                          setDraft(setSectionLabel(draft, section.id, e.target.value));
                        }}
                        className="bg-transparent border-b border-m-border text-white font-semibold text-sm flex-1 min-w-[160px] px-1 py-0.5"
                      />
                      <button
                        type="button"
                        className="ui-btn text-xs min-h-9 px-2 py-1"
                        disabled={sectionIdx === 0}
                        onClick={function () {
                          setDraft(moveLayoutSection(draft, section.id, -1));
                        }}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className="ui-btn text-xs min-h-9 px-2 py-1"
                        disabled={sectionIdx === draft.sections.length - 1}
                        onClick={function () {
                          setDraft(moveLayoutSection(draft, section.id, 1));
                        }}
                      >
                        Down
                      </button>
                    </div>
                    <ul className="space-y-1.5">
                      {rows.map(function (line) {
                        const locked = line.kind === "header" || line.kind === "total";
                        return (
                          <li
                            key={line.id}
                            className={
                              "grid grid-cols-12 gap-2 items-center rounded-md px-2 py-1.5 " +
                              (line.hidden ? "opacity-50" : "bg-black/20")
                            }
                            data-testid={"statement-builder-line-" + line.id}
                          >
                            <input
                              className="col-span-4 bg-transparent border-b border-m-border/60 text-sm text-white px-1 py-0.5"
                              value={line.label}
                              onChange={function (e) {
                                setDraft(setLineLabel(draft, line.id, e.target.value));
                              }}
                            />
                            <span className="col-span-2 text-[10px] uppercase tracking-wide text-commentary">
                              {line.kind}
                            </span>
                            {locked ? (
                              <span className="col-span-3 text-xs text-commentary">Section locked</span>
                            ) : (
                              <select
                                className="col-span-3 bg-m-dark border border-m-border rounded px-1 py-1 text-xs text-white"
                                value={line.sectionId}
                                onChange={function (e) {
                                  setDraft(setLineSection(draft, line.id, e.target.value));
                                }}
                              >
                                {draft.sections.map(function (opt) {
                                  return (
                                    <option key={opt.id} value={opt.id}>
                                      {opt.label}
                                    </option>
                                  );
                                })}
                              </select>
                            )}
                            <div className="col-span-3 flex flex-wrap justify-end gap-1">
                              <button
                                type="button"
                                className="ui-btn text-xs min-h-8 px-2 py-0.5"
                                onClick={function () {
                                  setDraft(moveLayoutLine(draft, line.id, -1));
                                }}
                              >
                                Up
                              </button>
                              <button
                                type="button"
                                className="ui-btn text-xs min-h-8 px-2 py-0.5"
                                onClick={function () {
                                  setDraft(moveLayoutLine(draft, line.id, 1));
                                }}
                              >
                                Down
                              </button>
                              <button
                                type="button"
                                className="ui-btn text-xs min-h-8 px-2 py-0.5"
                                onClick={function () {
                                  setDraft(setLineHidden(draft, line.id, !line.hidden));
                                }}
                              >
                                {line.hidden ? "Show" : "Hide"}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          </CardShell>
        </div>
      </div>
    </StatementChrome>
  );
}
