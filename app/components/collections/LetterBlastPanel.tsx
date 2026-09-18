"use client";

import { useEffect, useMemo, useState } from "react";
import { UiError, UiLoading } from "../UiStates";
import {
  CUSTOMER_EMAIL_XREF_PATH,
  customerEmailStatusLabel,
} from "../../lib/collections/customerEmailXref";
import type { BlastCustomerPack, LetterBlastResult, LetterBlastRow } from "../../lib/collections/letterBlast";
import {
  buildLetterBlastBody,
  postCollectionLetterBlast,
  type LetterType,
} from "../../lib/collections/letterClient";

function statusTone(row: LetterBlastRow): string {
  if (row.status === "sent") return "border-emerald-500/30 bg-emerald-950/20 text-emerald-200";
  if (row.status === "error") return "border-red-500/30 bg-red-950/20 text-red-200";
  if (row.emailStatus === "found") return "border-m-accent/40 bg-m-accent/10 text-white";
  if (row.emailStatus === "missing") return "border-amber-500/30 bg-amber-950/20 text-amber-100";
  return "border-m-border bg-m-card/60 text-m-text-muted";
}

export default function LetterBlastPanel({
  letterType,
  packs,
  busy,
  onBusy,
  onClose,
  onFlash,
  onError,
}: {
  letterType: LetterType | null;
  packs: BlastCustomerPack[];
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onFlash: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<LetterBlastResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);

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
      postCollectionLetterBlast(buildLetterBlastBody(letterType, invoiceIds, overrides, true, packs)).then(function (result) {
        if (cancelled) return;
        setLoadingPreview(false);
        if (!result.ok || !result.result) {
          setPreviewError(result.error || "Could not preview blast recipients.");
          return;
        }
        setPreview(result.result);
      });
      return function () {
        cancelled = true;
      };
    },
    [letterType && letterType.id, invoiceIds.join("|")]
  );

  const rows: LetterBlastRow[] = preview
    ? preview.rows
    : packs.map(function (pack) {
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
          subject: null,
          filename: null,
        };
      });

  const readyCount = useMemo(
    function () {
      let n = 0;
      for (let i = 0; i < rows.length; i++) {
        const override = String(overrides[rows[i].customerId] || "").trim();
        if (override || (rows[i].emailStatus === "found" && rows[i].email)) n += 1;
      }
      return n;
    },
    [rows, overrides]
  );

  async function runSend() {
    if (!letterType) {
      onError("Pick a collection letter type.");
      return;
    }
    if (!invoiceIds.length) {
      onError("Select invoices on at least one customer.");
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
    const sent = result.result.sent;
    const skipped = result.result.skipped;
    const errors = result.result.errors;
    onFlash(
      "Blast: " +
        sent +
        " sent, " +
        skipped +
        " skipped" +
        (errors ? ", " + errors + " error" + (errors === 1 ? "" : "s") : "") +
        " · one email per customer."
    );
  }

  return (
    <div className="doc-form mb-5 p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="doc-label">Blast email</p>
          <h2 className="text-lg font-semibold text-white">One letter per selected customer</h2>
          <p className="mt-1 max-w-2xl text-sm text-m-text-muted">
            Each customer only receives their own invoices and PDF. Recipient path:{" "}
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

      <ul className="space-y-2" aria-label="Blast email recipients">
        {rows.map(function (row) {
          return (
            <li key={row.customerId} className={"rounded-lg border px-3 py-3 " + statusTone(row)}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-white">{row.customerName}</p>
                  <p className="text-xs text-m-text-muted">
                    {row.customerId}
                    {" · "}
                    {row.invoiceCount} invoice{row.invoiceCount === 1 ? "" : "s"}
                    {row.invoiceIds.length ? " · " + row.invoiceIds.slice(0, 4).join(", ") : ""}
                    {row.invoiceIds.length > 4 ? "…" : ""}
                  </p>
                  <p className="mt-1 text-xs">
                    <span className="uppercase tracking-wide text-[10px] text-m-accent">
                      {row.status === "sent"
                        ? "Sent"
                        : row.status === "error"
                          ? "Error"
                          : row.status === "skipped"
                            ? "Skipped"
                            : customerEmailStatusLabel(row.emailStatus)}
                    </span>
                    <span className="ml-2 text-m-text-muted">{row.emailLabel}</span>
                  </p>
                  {row.error ? <p className="mt-1 text-xs text-red-200">{row.error}</p> : null}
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
                    disabled={busy || row.status === "sent"}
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
          {invoiceIds.length === 1 ? "" : "s"} · {readyCount} ready to send
          {preview && !preview.xrefLoaded ? " · xref not loaded" : ""}
        </p>
        <button
          type="button"
          className="ui-btn-primary"
          disabled={busy || !readyCount || !letterType}
          onClick={runSend}
        >
          {busy ? "Sending…" : "Send " + readyCount + " email" + (readyCount === 1 ? "" : "s")}
        </button>
      </div>
    </div>
  );
}
