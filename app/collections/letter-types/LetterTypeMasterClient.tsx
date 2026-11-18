"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import LetterDocumentPreview from "../../components/collections/LetterDocumentPreview";
import LetterheadSettingsForm from "../../components/collections/LetterheadSettingsForm";
import { UiEmpty, UiLoading } from "../../components/UiStates";
import { COLLECTIONS_LETTERHEAD_HREF } from "../../lib/collections/routes";
import { PUBLIC_UI_ERROR_MESSAGE, apiUiErrorText } from "../../lib/http/publicErrorMessage";

type LetterTypeMaster = {
  id: string;
  name: string;
  key: string;
  subject: string;
  greeting: string;
  paragraphs: string[];
  closing: string;
  body: string;
  active: boolean;
  seeded: boolean;
  sortOrder: number;
  updatedAt: string | null;
};

type Draft = {
  name: string;
  key: string;
  subject: string;
  greeting: string;
  body: string;
  closing: string;
  active: boolean;
};

const PLACEHOLDERS = "{invoiceId} {customerName} {invoiceDate} {dueDate} {balance} {daysPastDue}";

function emptyDraft(): Draft {
  return {
    name: "",
    key: "",
    subject: "Collections letter — Invoice {invoiceId}",
    greeting: "Dear Accounts Payable,",
    body: "",
    closing: "Sincerely,\nCollections\nMCubed Collections",
    active: true,
  };
}

function fromMaster(row: LetterTypeMaster): Draft {
  return {
    name: row.name,
    key: row.key,
    subject: row.subject,
    greeting: row.greeting,
    body: row.body || (row.paragraphs || []).join("\n\n"),
    closing: row.closing,
    active: row.active,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function mapMaster(value: unknown): LetterTypeMaster | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = text(row.id);
  const key = text(row.key) || id;
  const name = text(row.name) || key;
  if (!id && !key) return null;
  const paragraphs = Array.isArray(row.paragraphs)
    ? row.paragraphs.map(function (line) {
        return String(line == null ? "" : line);
      })
    : [];
  return {
    id: id || key,
    name: name,
    key: key || id,
    subject: String(row.subject == null ? "" : row.subject),
    greeting: String(row.greeting == null ? "" : row.greeting),
    paragraphs: paragraphs,
    closing: String(row.closing == null ? "" : row.closing),
    body: text(row.body) || paragraphs.join("\n\n"),
    active: row.active !== false,
    seeded: row.seeded === true,
    sortOrder: Number(row.sortOrder != null ? row.sortOrder : row.sort_order) || 0,
    updatedAt: text(row.updatedAt != null ? row.updatedAt : row.updated_at) || null,
  };
}

export default function LetterTypeMasterClient() {
  const [rows, setRows] = useState<LetterTypeMaster[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [busy, setBusy] = useState(false);

  const selected = useMemo(
    function () {
      if (!selectedId) return null;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].id === selectedId) return rows[i];
      }
      return null;
    },
    [rows, selectedId]
  );

  async function load(selectId?: string | null, quiet?: boolean) {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/collections/letter-types?all=1", { cache: "no-store" });
      const payload = await res.json().catch(function () {
        return null;
      });
      if (!res.ok) {
        const rec = asRecord(payload);
        setError(apiUiErrorText(text(rec && rec.error) || "Letter types unavailable (" + res.status + ")", res.status));
        setLoading(false);
        return;
      }
      const list = Array.isArray(payload) ? payload : [];
      const mapped: LetterTypeMaster[] = [];
      for (let i = 0; i < list.length; i++) {
        const row = mapMaster(list[i]);
        if (row) mapped.push(row);
      }
      setRows(mapped);
      const keep = selectId || selectedId;
      let next: LetterTypeMaster | null = null;
      if (keep) {
        for (let i = 0; i < mapped.length; i++) {
          if (mapped[i].id === keep) next = mapped[i];
        }
      }
      if (!next) next = mapped[0] || null;
      setCreating(false);
      setSelectedId(next ? next.id : null);
      setDraft(next ? fromMaster(next) : emptyDraft());
    } catch (e: any) {
      setError(PUBLIC_UI_ERROR_MESSAGE);
    }
    setLoading(false);
  }

  useEffect(function () {
    load();
  }, []);

  function startCreate() {
    setCreating(true);
    setSelectedId(null);
    setDraft(emptyDraft());
    setFlash(null);
    setError(null);
  }

  function selectRow(row: LetterTypeMaster) {
    setCreating(false);
    setSelectedId(row.id);
    setDraft(fromMaster(row));
    setFlash(null);
    setError(null);
  }

  async function onSave(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFlash(null);
    try {
      const payload = {
        name: draft.name,
        key: draft.key,
        subject: draft.subject,
        greeting: draft.greeting,
        body: draft.body,
        closing: draft.closing,
        active: draft.active,
      };
      const res = creating
        ? await fetch("/api/collections/letter-types", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/collections/letter-types/" + encodeURIComponent(selectedId || ""), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      const json = await res.json().catch(function () {
        return null;
      });
      const rec = asRecord(json);
      if (!res.ok) {
        setError(apiUiErrorText(text(rec && rec.error) || "Save failed (" + res.status + ")", res.status));
        setBusy(false);
        return;
      }
      const saved = mapMaster(rec && rec.type);
      setFlash(creating ? "Created " + (saved ? saved.name : draft.name) + "." : "Saved " + (saved ? saved.name : draft.name) + ".");
      await load(saved ? saved.id : selectedId, true);
    } catch (e: any) {
      setError(PUBLIC_UI_ERROR_MESSAGE);
    }
    setBusy(false);
  }

  async function setActive(next: boolean) {
    if (!selectedId || creating) return;
    setBusy(true);
    setError(null);
    setFlash(null);
    try {
      const res = await fetch("/api/collections/letter-types/" + encodeURIComponent(selectedId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: next }),
      });
      const json = await res.json().catch(function () {
        return null;
      });
      const rec = asRecord(json);
      if (!res.ok) {
        setError(apiUiErrorText(text(rec && rec.error) || "Update failed (" + res.status + ")", res.status));
        setBusy(false);
        return;
      }
      const saved = mapMaster(rec && rec.type);
      setFlash((next ? "Reactivated " : "Deactivated ") + (saved ? saved.name : "letter type") + ".");
      await load(saved ? saved.id : selectedId, true);
    } catch (e: any) {
      setError(PUBLIC_UI_ERROR_MESSAGE);
    }
    setBusy(false);
  }

  const editorTitle = creating ? "New letter type" : selected ? selected.name : "Letter type";

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Letter type master</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Add, edit, or deactivate collection letter types. PDF print packs read this live template text and lay it
          out as a distributor statement — letterhead, invoice table, totals, and remit CTA. Reminder, Past due, and
          Final notice were seeded from the original #119 templates and stay editable here.
        </p>
        <Link href={COLLECTIONS_LETTERHEAD_HREF} className="mt-3 inline-flex text-sm text-m-accent-2 underline-offset-2 hover:underline">
          Jump to Document settings
        </Link>
      </div>

      <div className="mb-6">
        <LetterheadSettingsForm />
      </div>

      {flash ? (
        <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 text-sm text-emerald-200" role="status">
          {flash}
        </p>
      ) : null}
      {error ? (
        <p className="mb-4 text-sm text-rose-300" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? <UiLoading label="Loading letter types" /> : null}

      {!loading ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]">
          <section className="ui-card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-m-border px-4 py-3">
              <h2 className="text-sm font-semibold text-white">Types</h2>
              <button type="button" className="ui-btn-primary px-3 text-xs" onClick={startCreate} disabled={busy}>
                Add type
              </button>
            </div>
            {rows.length ? (
              <ul>
                {rows.map(function (row) {
                  const activeRow = !creating && selectedId === row.id;
                  return (
                    <li key={row.id} className="border-b border-m-border/60 last:border-b-0">
                      <button
                        type="button"
                        className={`flex w-full items-start gap-2 px-4 py-3 text-left text-sm ${
                          activeRow ? "bg-m-dark/80 text-white" : "text-m-text hover:bg-m-dark/40 hover:text-white"
                        }`}
                        onClick={function () {
                          selectRow(row);
                        }}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{row.name}</span>
                          <span className="mt-0.5 block truncate text-xs text-m-text-muted">{row.key}</span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          {row.seeded ? (
                            <span className="rounded-full border border-m-border px-2 py-0.5 text-[10px] uppercase tracking-wide text-m-text-muted">
                              Seeded
                            </span>
                          ) : null}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide ${
                              row.active
                                ? "border-emerald-500/30 text-emerald-200"
                                : "border-m-border text-m-text-muted"
                            }`}
                          >
                            {row.active ? "Active" : "Inactive"}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="p-4">
                <UiEmpty>No letter types yet. Add one or wait for Reminder / Past due / Final notice to seed.</UiEmpty>
              </div>
            )}
          </section>

          <section className="doc-form p-4 sm:p-6">
            {!creating && !selected ? (
              <UiEmpty>Select a letter type or add a new one.</UiEmpty>
            ) : (
              <form onSubmit={onSave} className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-m-accent-2">Template</p>
                    <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">{editorTitle}</h2>
                    <p className="mt-1 text-xs text-m-text-muted">
                      Placeholders: <code className="text-m-accent-2/90">{PLACEHOLDERS}</code>
                    </p>
                  </div>
                  {!creating && selected ? (
                    <button
                      type="button"
                      className="ui-btn px-3 text-xs"
                      disabled={busy}
                      onClick={function () {
                        setActive(!selected.active);
                      }}
                    >
                      {selected.active ? "Deactivate" : "Reactivate"}
                    </button>
                  ) : null}
                </div>

                <div className="doc-form-section grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="doc-label">Name</span>
                  <input
                    className="doc-input"
                    value={draft.name}
                    required
                    onChange={function (event) {
                      setDraft({ ...draft, name: event.target.value });
                    }}
                  />
                </label>

                <label className="block">
                  <span className="doc-label">Key</span>
                  <input
                    className="doc-input"
                    value={draft.key}
                    placeholder="auto from name"
                    disabled={!creating || !!(selected && selected.seeded)}
                    onChange={function (event) {
                      setDraft({ ...draft, key: event.target.value });
                    }}
                  />
                  <span className="mt-1 block text-xs text-m-text-muted">
                    {creating
                      ? "Used by Letters assign/PDF as letterTypeId and key. Leave blank to slugify the name."
                      : selected && selected.seeded
                        ? "Seeded keys stay reminder, past-due, and final-notice so the Letters UI contract does not change."
                        : "Key is locked after create so assignment history stays stable."}
                  </span>
                </label>
                </div>

                <div className="doc-form-section space-y-4">
                <label className="block">
                  <span className="doc-label">Subject</span>
                  <input
                    className="doc-input"
                    value={draft.subject}
                    onChange={function (event) {
                      setDraft({ ...draft, subject: event.target.value });
                    }}
                  />
                </label>

                <label className="block">
                  <span className="doc-label">Greeting</span>
                  <input
                    className="doc-input"
                    value={draft.greeting}
                    onChange={function (event) {
                      setDraft({ ...draft, greeting: event.target.value });
                    }}
                  />
                </label>

                <label className="block">
                  <span className="doc-label">
                    Body / template text
                  </span>
                  <textarea
                    className="doc-input min-h-[12rem] font-mono text-[13px] leading-relaxed"
                    value={draft.body}
                    required={creating}
                    onChange={function (event) {
                      setDraft({ ...draft, body: event.target.value });
                    }}
                  />
                  <span className="mt-1 block text-xs text-m-text-muted">
                    This is the copy PDF generation fills. Separate paragraphs with a blank line.
                  </span>
                </label>
                </div>

                <div className="doc-form-section">
                <label className="block">
                  <span className="doc-label">Closing</span>
                  <textarea
                    className="doc-input min-h-[6rem]"
                    value={draft.closing}
                    onChange={function (event) {
                      setDraft({ ...draft, closing: event.target.value });
                    }}
                  />
                </label>
                </div>

                {creating ? (
                  <label className="flex items-center gap-2 text-sm text-m-text">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-m-accent"
                      checked={draft.active}
                      onChange={function (event) {
                        setDraft({ ...draft, active: event.target.checked });
                      }}
                    />
                    Active (shows in the Letters picker)
                  </label>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <button type="submit" className="ui-btn-primary" disabled={busy}>
                    {busy ? "Saving…" : creating ? "Create letter type" : "Save letter"}
                  </button>
                  {creating ? (
                    <button
                      type="button"
                      className="ui-btn"
                      disabled={busy}
                      onClick={function () {
                        if (rows[0]) selectRow(rows[0]);
                        else {
                          setCreating(false);
                          setDraft(emptyDraft());
                        }
                      }}
                    >
                      Cancel
                    </button>
                  ) : null}
                </div>

                <div className="doc-form-section">
                  <p className="doc-label">Statement preview</p>
                  <LetterDocumentPreview
                    senderName="Company sender"
                    typeName={draft.name || "Collections letter"}
                    subject={draft.subject}
                    greeting={draft.greeting}
                    body={draft.body}
                    closing={draft.closing}
                  />
                </div>
              </form>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
