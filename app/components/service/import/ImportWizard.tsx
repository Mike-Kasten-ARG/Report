"use client";

import { useCallback, useEffect, useState } from "react";
import { SERVICE_IMPORT_API } from "../../../lib/service/routes";

const SERVICE_IMPORT_PREVIEW_API = SERVICE_IMPORT_API + "/preview";
const SERVICE_IMPORT_COMMIT_API = SERVICE_IMPORT_API + "/commit";
import { btnGhost, btnPrimary, inputClass, ServiceError, ServiceHeading, tdClass, thClass, UiEmpty, UiLoading } from "../b/_ui";

type Entity = "customers" | "locations" | "equipment" | "pricebook_parts" | "pricebook_services" | "equipment_models";
type FieldDef = { key: string; label: string; required?: boolean };
type PreviewRow = { row: number; action: string; values: Record<string, string>; message?: string };

function previewSummary(values: Record<string, string>) {
  const preferred = ["name", "sku", "serial", "address", "phone", "email", "description"];
  const parts: string[] = [];
  for (let i = 0; i < preferred.length; i++) {
    const v = String(values[preferred[i]] || "").trim();
    if (v) parts.push(v);
  }
  if (!parts.length) {
    const keys = Object.keys(values);
    for (let i = 0; i < keys.length && parts.length < 3; i++) {
      const v = String(values[keys[i]] || "").trim();
      if (v) parts.push(v);
    }
  }
  return parts.join(" · ");
}

const ENTITY_LABELS: Record<Entity, string> = {
  customers: "Customers",
  locations: "Locations",
  equipment: "Installed equipment",
  pricebook_parts: "Pricebook materials",
  pricebook_services: "Pricebook services",
  equipment_models: "Equipment models",
};

export default function ImportWizard() {
  const [entity, setEntity] = useState<Entity>("customers");
  const [fields, setFields] = useState<Record<string, FieldDef[]>>({});
  const [file, setFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState("");
  const [filename, setFilename] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [counts, setCounts] = useState({ insert: 0, update: 0, skip: 0, errors: [] as { row: number; message: string }[] });
  const [step, setStep] = useState<"upload" | "map" | "preview" | "done">("upload");
  const [result, setResult] = useState<{
    inserted: number;
    updated: number;
    skipped: number;
    imported: number;
    total: number;
    partial: boolean;
    status: string;
    errors: { row: number; message: string }[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [batches, setBatches] = useState<{
    id: string;
    entity: string;
    filename: string;
    status: string;
    inserted: number;
    updated: number;
    imported?: number;
    total?: number;
    partial?: boolean;
    created_at: string;
  }[]>([]);

  const loadMeta = useCallback(function () {
    fetch(SERVICE_IMPORT_API, { cache: "no-store" })
      .then(async function (res) {
        const body = await res.json().catch(function () { return {}; });
        if (body.fields) setFields(body.fields);
        if (Array.isArray(body.batches)) setBatches(body.batches);
        if (!res.ok && body.error) {
          setError(body.error);
          setStatus(res.status);
        }
      })
      .catch(function () {});
  }, []);

  useEffect(function () { loadMeta(); }, [loadMeta]);

  async function postJson(url: string, payload: unknown) {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const body = await res.json().catch(function () { return { error: "Couldn't import" }; });
    if (!res.ok || body.error) {
      setError(body.error || "Couldn't import");
      setStatus(res.status);
      return null;
    }
    return body;
  }

  async function onFile(next: File | null) {
    setFile(next);
    setError(null);
    if (!next) return;
    const text = await next.text();
    setCsvText(text);
    setFilename(next.name);
  }

  async function runPreview() {
    setBusy(true);
    setError(null);
    const body = await postJson(SERVICE_IMPORT_PREVIEW_API, {
      entity: entity,
      filename: filename || (file && file.name) || "upload.csv",
      csvText: csvText,
      mapping: mapping,
    });
    setBusy(false);
    if (!body) return;
    setHeaders(body.headers || []);
    setMapping(body.mapping || mapping);
    setPreview(body.preview || []);
    setCounts({
      insert: body.wouldInsert || 0,
      update: body.wouldUpdate || 0,
      skip: body.wouldSkip || 0,
      errors: body.errors || [],
    });
    setStep("preview");
  }

  async function firstPreview() {
    setBusy(true);
    setError(null);
    const body = await postJson(SERVICE_IMPORT_PREVIEW_API, {
      entity: entity,
      filename: filename || (file && file.name) || "upload.csv",
      csvText: csvText,
    });
    setBusy(false);
    if (!body) return;
    setHeaders(body.headers || []);
    setMapping(body.mapping || {});
    setPreview(body.preview || []);
    setCounts({
      insert: body.wouldInsert || 0,
      update: body.wouldUpdate || 0,
      skip: body.wouldSkip || 0,
      errors: body.errors || [],
    });
    setStep("map");
  }

  async function commit() {
    setBusy(true);
    setError(null);
    const body = await postJson(SERVICE_IMPORT_COMMIT_API, {
      entity: entity,
      filename: filename || "upload.csv",
      csvText: csvText,
      mapping: mapping,
    });
    setBusy(false);
    if (!body) return;
    const inserted = body.inserted || 0;
    const updated = body.updated || 0;
    setResult({
      inserted: inserted,
      updated: updated,
      skipped: body.skipped || 0,
      imported: body.imported != null ? body.imported : inserted + updated,
      total: body.total != null ? body.total : body.rowCount || 0,
      partial: !!body.partial || body.status === "partial",
      status: body.status || "committed",
      errors: Array.isArray(body.errors) ? body.errors : [],
    });
    setStep("done");
    loadMeta();
  }

  const entityFields = fields[entity] || [];

  return (
    <div>
      <ServiceHeading
        eyebrow="AskMike Service"
        title="Import from ServiceTitan"
        sub="Upload a CSV export, map columns (headers vary by account), preview, then commit. Re-runs update existing ServiceTitan ids."
      />
      {error ? <ServiceError error={error} status={status} /> : null}
      <div className="mb-6 flex flex-wrap gap-2">
        {(Object.keys(ENTITY_LABELS) as Entity[]).map(function (id) {
          return (
            <button key={id} type="button" className={entity === id ? btnPrimary : btnGhost} onClick={function () { setEntity(id); setStep("upload"); }}>
              {ENTITY_LABELS[id]}
            </button>
          );
        })}
      </div>
      {step === "upload" ? (
        <div className="rounded-lg border border-m-border bg-m-card p-4">
          <p className="mb-2 text-sm text-m-text-muted">CSV only, up to 2 MB / 5,000 rows. If you have an Excel export, use Save As → CSV.</p>
          <input type="file" accept=".csv,text/csv" onChange={function (e) { onFile(e.target.files && e.target.files[0] ? e.target.files[0] : null); }} />
          <div className="mt-4">
            <button type="button" className={btnPrimary} disabled={!csvText || busy} onClick={firstPreview}>Map columns</button>
          </div>
        </div>
      ) : null}
      {step === "map" ? (
        <div className="rounded-lg border border-m-border bg-m-card p-4">
          <p className="mb-3 text-sm text-white">Match each AskMike Service field to a column from {filename}.</p>
          <div className="space-y-2">
            {entityFields.map(function (field) {
              return (
                <label key={field.key} className="grid gap-1 sm:grid-cols-2 sm:items-center">
                  <span className="text-sm text-white">{field.label}{field.required ? " *" : ""}</span>
                  <select className={inputClass} value={mapping[field.key] || ""} onChange={function (e) { setMapping({ ...mapping, [field.key]: e.target.value || null }); }}>
                    <option value="">— skip —</option>
                    {headers.map(function (h) { return <option key={h} value={h}>{h}</option>; })}
                  </select>
                </label>
              );
            })}
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" className={btnGhost} onClick={function () { setStep("upload"); }}>Back</button>
            <button type="button" className={btnPrimary} disabled={busy} onClick={runPreview}>{busy ? "Working…" : "Preview"}</button>
          </div>
        </div>
      ) : null}
      {step === "preview" ? (
        <div className="rounded-lg border border-m-border bg-m-card p-4">
          <p className="mb-3 text-sm text-white">Would insert {counts.insert}, update {counts.update}, skip {counts.skip}.</p>
          {preview.length === 0 ? <UiEmpty>No data rows.</UiEmpty> : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead><tr><th className={thClass}>Row</th><th className={thClass}>Action</th><th className={thClass}>Values</th></tr></thead>
                <tbody>
                  {preview.map(function (row) {
                    return (
                      <tr key={row.row} className="border-t border-m-border">
                        <td className={tdClass}>{row.row}</td>
                        <td className={tdClass}>{row.action}{row.message ? " · " + row.message : ""}</td>
                        <td className={tdClass}>{previewSummary(row.values)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {counts.errors.length ? <p className="mt-2 text-sm text-alert-critical">{counts.errors.length} row(s) will be skipped.</p> : null}
          <div className="mt-4 flex gap-2">
            <button type="button" className={btnGhost} onClick={function () { setStep("map"); }}>Back</button>
            <button type="button" className={btnPrimary} disabled={busy} onClick={commit}>{busy ? "Working…" : "Commit import"}</button>
          </div>
        </div>
      ) : null}
      {step === "done" && result ? (
        <div className="rounded-lg border border-m-border bg-m-card p-4">
          <p className="text-white">{result.imported} of {result.total} imported{result.partial ? " (partial)" : ""}.</p>
          {result.errors.length ? (
            <ul className="mt-2 space-y-1 text-sm text-alert-critical">
              {result.errors.map(function (row) {
                return <li key={row.row + "-" + row.message}>Row {row.row}: {row.message}</li>;
              })}
            </ul>
          ) : null}
          <button type="button" className={btnPrimary + " mt-4"} onClick={function () { setStep("upload"); setResult(null); setCsvText(""); setFile(null); }}>Import another file</button>
        </div>
      ) : null}
      {busy && step !== "preview" ? <UiLoading label="Working" /> : null}
      <div className="mt-8">
        <p className="mb-2 text-xs uppercase tracking-wide text-m-text-muted">Recent batches</p>
        {batches.length === 0 ? <p className="text-sm text-m-text-muted">None yet.</p> : (
          <ul className="space-y-1 text-sm text-white/80">
            {batches.map(function (b) {
              const imported = b.imported != null ? b.imported : (b.inserted || 0) + (b.updated || 0);
              const total = b.total != null ? b.total : 0;
              const label = b.partial || b.status === "partial" ? "Partial (" + imported + " of " + total + ")" : b.status;
              return <li key={b.id}>{b.filename || b.entity} · {label}</li>;
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
