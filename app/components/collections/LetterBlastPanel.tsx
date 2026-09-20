"use client";

import { useEffect, useMemo, useState } from "react";
import { UiError, UiLoading } from "../UiStates";
import {
  CUSTOMER_EMAIL_XREF_PATH,
  customerEmailStatusLabel,
} from "../../lib/collections/customerEmailXref";
import type { BlastCustomerPack, LetterBlastResult, LetterBlastRow } from "../../lib/collections/letterBlast";
import {
  buildLetterActionBody,
  buildLetterBlastBody,
  postCollectionLetterBlast,
  printCollectionLettersPdf,
  triggerPdfDownload,
  type LetterType,
} from "../../lib/collections/letterClient";
import { letterSendSkipLabel, letterSendStatusLabel } from "../../lib/collections/letterSendSafeguards";

function statusTone(row: LetterBlastRow): string {
  if (row.status === "mocked" || row.status === "dry_run" || row.status === "sent") {
    return "border-emerald-500/30 bg-emerald-950/20 text-emerald-200";
  }
  if (row.status === "error" || row.status === "blocked" || row.emailStatus === "invalid") {
    return "border-red-500/30 bg-red-950/20 text-red-200";
  }
  if (row.skipReason === "already_sent") return "border-sky-500/30 bg-sky-950/20 text-sky-100";
  if (row.emailStatus === "found" && row.disposition === "would_send") {
    return "border-m-accent/40 bg-m-accent/10 text-white";
  }
  if (row.emailStatus === "missing") return "border-amber-500/30 bg-amber-950/20 text-amber-100";
  return "border-m-border bg-m-card/60 text-m-text-muted";
}

function emptyRow(pack: BlastCustomerPack): LetterBlastRow {
  return {
    customerId: pack.customerId,
    customerName: pack.customerName,
    invoiceIds: pack.invoiceIds,
    invoiceCount: pack.invoiceIds.length,
    email: null,
    emailStatus: "xref_not_loaded",
    emailSource: "stub",
    emailLabel: customerEmailStatusLabel("xref_not_loaded"),
    emailPath: CUSTOMER_EMAIL_XREF_PATH,
    status: "preview",
    skipReason: "xref_not_loaded",
    error: null,
    assignmentId: null,
    sendId: null,
    subject: null,
    filename: null,
    messageText: null,
    messageHtml: null,
    wouldSendTo: null,
    disposition: "skip",
    duplicateOf: null,
    sendMode: "mock",
    provider: null,
    providerMessageId: null,
  };
}

function rowLabel(row: LetterBlastRow): string {
  if (row.status === "preview") {
    if (row.disposition === "would_send" && row.wouldSendTo) return "Will receive";
    if (row.emailStatus === "invalid" || row.disposition === "block") return "Blocked";
    if (row.skipReason === "already_sent") return "Already recorded";
    return customerEmailStatusLabel(row.emailStatus);
  }
  return letterSendStatusLabel(row.status);
}

export default function LetterBlastPanel({
  letterType,
  packs,
  busy,
  onBusy,
  onClose,
  onFlash,
  onError,
  onRecorded,
}: {
  letterType: LetterType | null;
  packs: BlastCustomerPack[];
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onFlash: (message: string) => void;
  onError: (message: string) => void;
  onRecorded?: () => void;
}) {
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<LetterBlastResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [openPreview, setOpenPreview] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);

  const invoiceIds = useMemo(
    function () {
      const ids: string[] = [];
      for (let i = 0; i < packs.length; i++) {
        for (let j = 0; j < packs[i].invoiceIds.length; j++) ids.push(packs[i].invoiceIds[j]);
      }
      return ids;
    },
    [packs]
  );

  const overrideKey = Object.keys(overrides)
    .sort()
    .map(function (id) {
      return id + "=" + overrides[id];
    })
    .join("|");

  useEffect(
    function () {
      let cancelled = false;
      if (!letterType || !invoiceIds.length) {
        setLoadingPreview(false);
        return function () {
          cancelled = true;
        };
      }
      setLoadingPreview(true);
      setPreviewError(null);
      const timer = window.setTimeout(function () {
        postCollectionLetterBlast(buildLetterBlastBody(letterType, invoiceIds, overrides, true, packs)).then(function (result) {
          if (cancelled) return;
          setLoadingPreview(false);
          if (!result.ok || !result.result) {
            setPreviewError(result.error || "Could not preview blast recipients.");
            return;
          }
          setPreview(result.result);
        });
      }, overrideKey ? 280 : 0);
      return function () {
        cancelled = true;
        window.clearTimeout(timer);
      };
    },
    [letterType && letterType.id, invoiceIds.join("|"), overrideKey]
  );

  const rows: LetterBlastRow[] = preview ? preview.rows : packs.map(emptyRow);

  const readyCount = useMemo(
    function () {
      let n = 0;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].disposition === "would_send" && rows[i].wouldSendTo) n += 1;
      }
      return n;
    },
    [rows]
  );

  const receiveRows = rows.filter(function (row) {
    return row.disposition === "would_send" && !!row.wouldSendTo;
  });
  const skipRows = rows.filter(function (row) {
    return row.disposition === "skip";
  });
  const blockRows = rows.filter(function (row) {
    return row.disposition === "block" || row.emailStatus === "invalid";
  });

  async function previewPdf(row: LetterBlastRow) {
    if (!letterType) return;
    setPdfBusy(row.customerId);
    onError("");
    const result = await printCollectionLettersPdf(buildLetterActionBody(letterType, row.invoiceIds, row.customerId));
    setPdfBusy(null);
    if (result.ok === false) {
      onError(result.error || "Could not preview PDF attachment.");
      return;
    }
    if (result.kind === "url") {
      window.open(result.url, "_blank", "noopener");
      return;
    }
    triggerPdfDownload(result.blob, row.filename || result.filename);
  }

  async function runSend() {
    if (!letterType) {
      onError("Pick a collection letter type.");
      return;
    }
    if (!invoiceIds.length) {
      onError("Select invoices on at least one customer.");
      return;
    }
    if (blockRows.length) {
      onError("Fix or clear invalid emails before recording this blast.");
      return;
    }
    onBusy(true);
    onError("");
    const result = await postCollectionLetterBlast(buildLetterBlastBody(letterType, invoiceIds, overrides, false, packs));
    onBusy(false);
    if (!result.ok || !result.result) {
      onError(result.status === 401 ? "Unauthorized" : result.error || "Blast email failed.");
      return;
    }
    setPreview(result.result);
    const mode = result.result.sendMode === "dry_run" ? "dry-run" : "mock";
    onFlash(
      "No live email. " +
        mode +
        ": " +
        (result.result.dryRun + result.result.mocked) +
        " recorded, " +
        result.result.skipped +
        " skipped, " +
        result.result.blocked +
        " blocked" +
        (result.result.errors ? ", " + result.result.errors + " error" + (result.result.errors === 1 ? "" : "s") : "") +
        (result.result.alreadySent ? ", " + result.result.alreadySent + " already recorded" : "") +
        " · one email per customer."
    );
    if (onRecorded) onRecorded();
  }

  return (
    <div className="doc-form mb-5 p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="doc-label">Blast email safeguards</p>
          <h2 className="text-lg font-semibold text-white">Preview recipients — no live send</h2>
          <p className="mt-1 max-w-3xl text-sm text-m-text-muted">
            Live bulk email is blocked. Confirm records a {preview && preview.sendMode === "dry_run" ? "dry-run" : "mock"}{" "}
            send per customer (status + history only). Recipient path:{" "}
            <code className="text-white/80">{CUSTOMER_EMAIL_XREF_PATH}</code>
            {preview && preview.xrefLoaded ? "." : " — not loaded yet."} Overrides are this send only and are not stored.
          </p>
        </div>
        <button type="button" className="ui-btn px-3 text-xs" onClick={onClose} disabled={busy}>
          Close
        </button>
      </div>

      {loadingPreview ? <UiLoading label="Resolving recipients" /> : null}
      {previewError ? (
        <div className="mb-3">
          <UiError error={previewError} />
        </div>
      ) : null}

      <div className="mb-4 grid gap-3 lg:grid-cols-3" aria-label="Exact recipients preview">
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/10 px-3 py-3">
          <p className="text-[11px] uppercase tracking-wide text-emerald-200">Will receive</p>
          <p className="mt-1 text-lg font-semibold text-white">{receiveRows.length}</p>
          <ul className="mt-2 space-y-1 text-xs text-emerald-100">
            {receiveRows.length ? (
              receiveRows.map(function (row) {
                return (
                  <li key={"recv-" + row.customerId}>
                    {row.customerName} &lt;{row.wouldSendTo}&gt;
                  </li>
                );
              })
            ) : (
              <li className="text-m-text-muted">Nobody yet — add a valid override or wait for xref.</li>
            )}
          </ul>
        </div>
        <div className="rounded-lg border border-amber-500/25 bg-amber-950/10 px-3 py-3">
          <p className="text-[11px] uppercase tracking-wide text-amber-200">Skip</p>
          <p className="mt-1 text-lg font-semibold text-white">{skipRows.length}</p>
          <ul className="mt-2 space-y-1 text-xs text-amber-100">
            {skipRows.map(function (row) {
              return (
                <li key={"skip-" + row.customerId}>
                  {row.customerName} — {letterSendSkipLabel(row.skipReason) || row.emailLabel}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="rounded-lg border border-red-500/25 bg-red-950/10 px-3 py-3">
          <p className="text-[11px] uppercase tracking-wide text-red-200">Block</p>
          <p className="mt-1 text-lg font-semibold text-white">{blockRows.length}</p>
          <ul className="mt-2 space-y-1 text-xs text-red-100">
            {blockRows.length ? (
              blockRows.map(function (row) {
                return (
                  <li key={"block-" + row.customerId}>
                    {row.customerName} — {letterSendSkipLabel(row.skipReason) || "Invalid email"}
                  </li>
                );
              })
            ) : (
              <li className="text-m-text-muted">No invalid emails.</li>
            )}
          </ul>
        </div>
      </div>

      <ul className="space-y-2" aria-label="Blast email recipients">
        {rows.map(function (row) {
          const expanded = openPreview === row.customerId;
          return (
            <li key={row.customerId} className={"rounded-lg border px-3 py-3 " + statusTone(row)}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-white">{row.customerName}</p>
                  <p className="text-xs text-m-text-muted">
                    {row.customerId}
                    {" · "}
                    {row.invoiceCount} invoice{row.invoiceCount === 1 ? "" : "s"}
                    {row.invoiceIds.length ? " · " + row.invoiceIds.slice(0, 4).join(", ") : ""}
                    {row.invoiceIds.length > 4 ? "…" : ""}
                  </p>
                  <p className="mt-1 text-xs">
                    <span className="uppercase tracking-wide text-[10px] text-m-accent">{rowLabel(row)}</span>
                    <span className="ml-2 text-m-text-muted">
                      {row.wouldSendTo ? "To " + row.wouldSendTo : row.emailLabel}
                    </span>
                  </p>
                  {row.subject ? <p className="mt-1 text-xs text-white/80">Subject: {row.subject}</p> : null}
                  {row.filename ? <p className="text-xs text-m-text-muted">Attachment: {row.filename}</p> : null}
                  {row.duplicateOf ? (
                    <p className="mt-1 text-xs text-sky-100">Duplicate of send {row.duplicateOf.slice(0, 8)}…</p>
                  ) : null}
                  {row.error ? <p className="mt-1 text-xs text-red-200">{row.error}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="ui-btn px-2 text-xs"
                      disabled={busy}
                      onClick={function () {
                        setOpenPreview(expanded ? null : row.customerId);
                      }}
                    >
                      {expanded ? "Hide message" : "Preview message"}
                    </button>
                    <button
                      type="button"
                      className="ui-btn px-2 text-xs"
                      disabled={busy || pdfBusy === row.customerId || !letterType}
                      onClick={function () {
                        previewPdf(row);
                      }}
                    >
                      {pdfBusy === row.customerId ? "Opening PDF…" : "Preview PDF attachment"}
                    </button>
                  </div>
                  {expanded ? (
                    <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-white/10 bg-black/30 p-3 text-xs text-white/90">
                      {row.messageText || "No message body yet."}
                    </pre>
                  ) : null}
                </div>
                <label className="min-w-[14rem] flex-1 sm:max-w-sm">
                  <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">
                    Override (this send only)
                  </span>
                  <input
                    type="email"
                    className="doc-input"
                    value={overrides[row.customerId] || ""}
                    placeholder="placeholder path — not saved"
                    disabled={busy || row.status === "mocked" || row.status === "dry_run"}
                    onChange={function (event) {
                      const value = event.target.value;
                      setOverrides(function (prev) {
                        const next = Object.assign({}, prev);
                        if (!value.trim()) delete next[row.customerId];
                        else next[row.customerId] = value;
                        return next;
                      });
                    }}
                  />
                </label>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-m-text-muted">
          {packs.length} customer{packs.length === 1 ? "" : "s"} · {invoiceIds.length} invoice
          {invoiceIds.length === 1 ? "" : "s"} · {readyCount} ready to record
          {preview && !preview.xrefLoaded ? " · xref not loaded" : ""}
          {preview ? " · live send off" : ""}
        </p>
        <button
          type="button"
          className="ui-btn-primary"
          disabled={busy || !readyCount || !letterType || !!blockRows.length}
          onClick={runSend}
        >
          {busy
            ? "Recording…"
            : "Record " + readyCount + " " + (preview && preview.sendMode === "dry_run" ? "dry-run" : "mock") +
              (readyCount === 1 ? "" : "s") +
              " (no live email)"}
        </button>
      </div>
    </div>
  );
}
