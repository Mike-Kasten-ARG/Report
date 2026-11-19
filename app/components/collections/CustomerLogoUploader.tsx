"use client";

import { useEffect, useRef, useState } from "react";
import {
  fetchCustomerLogo,
  removeCustomerLogo,
  saveCustomerLogoUrl,
  uploadCustomerLogoFile,
  type CustomerLogoPayload,
} from "../../lib/collections/customerLogoClient";
import { apiUiErrorText } from "../../lib/http/publicErrorMessage";

export default function CustomerLogoUploader({
  customerId,
  customerName,
}: {
  customerId: string;
  customerName?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [logo, setLogo] = useState<CustomerLogoPayload | null>(null);
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"upload" | "url" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setError(null);
      setLogo(null);
      fetchCustomerLogo(customerId).then(function (result) {
        if (cancelled) return;
        setLogo(result.logo);
        setLoading(false);
        if (result.status === 401) setError("Unauthorized");
        else if (result.status === 403) setError("Master Collections access required.");
        else if (result.error) setError(apiUiErrorText(result.error, result.status));
      });
      return function () {
        cancelled = true;
      };
    },
    [customerId]
  );

  async function onFile(file: File | null) {
    if (!file) return;
    setBusy("upload");
    setError(null);
    const result = await uploadCustomerLogoFile(customerId, file);
    setBusy(null);
    if (result.logo) {
      setLogo(result.logo);
      setUrl("");
      return;
    }
    setError(apiUiErrorText(result.error || "Upload failed.", result.status));
  }

  async function onSaveUrl() {
    setBusy("url");
    setError(null);
    const result = await saveCustomerLogoUrl(customerId, url);
    setBusy(null);
    if (result.logo) {
      setLogo(result.logo);
      setUrl("");
      return;
    }
    setError(apiUiErrorText(result.error || "Save failed.", result.status));
  }

  async function onRemove() {
    setBusy("remove");
    setError(null);
    const result = await removeCustomerLogo(customerId);
    setBusy(null);
    if (result.ok) {
      setLogo(null);
      return;
    }
    setError(apiUiErrorText(result.error || "Remove failed.", result.status));
  }

  const label = customerName ? customerName : "this customer";

  return (
    <section className="rounded-xl border border-m-border bg-m-card/40 px-3 py-4" data-collections-slot="customer-logo">
      <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Customer logo</p>
      <p className="mt-1 text-sm text-m-text-muted">
        Optional artwork for {label} only. Printed letters can show this next to the company letterhead. No customer
        logo still prints.
      </p>
      {loading ? <p className="mt-3 text-sm text-m-text-muted">Loading logo…</p> : null}
      {!loading && logo ? (
        <div className="mt-3 rounded-lg border border-m-border bg-white p-3">
          {/* Preview only — letter PDF embeds the stored URL separately. */}
          <img src={logo.logoUrl} alt="" className="max-h-16 max-w-full object-contain" />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg"
          className="sr-only"
          onChange={function (event) {
            const file = event.target.files && event.target.files[0] ? event.target.files[0] : null;
            event.target.value = "";
            onFile(file);
          }}
        />
        <button
          type="button"
          className="ui-btn-primary px-3 text-sm"
          disabled={!!busy}
          onClick={function () {
            if (inputRef.current) inputRef.current.click();
          }}
        >
          {busy === "upload" ? "Uploading…" : logo ? "Replace logo" : "Upload logo"}
        </button>
        {logo ? (
          <button type="button" className="ui-btn px-3 text-sm" disabled={!!busy} onClick={onRemove}>
            {busy === "remove" ? "Removing…" : "Remove"}
          </button>
        ) : null}
      </div>
      <label className="mt-3 block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
          Or paste an https image URL
        </span>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            className="ui-input"
            value={url}
            onChange={function (event) {
              setUrl(event.target.value);
            }}
            placeholder="https://…"
            inputMode="url"
            autoComplete="off"
          />
          <button type="button" className="ui-btn px-3 text-sm" disabled={!!busy || !url.trim()} onClick={onSaveUrl}>
            {busy === "url" ? "Saving…" : "Save URL"}
          </button>
        </div>
      </label>
      {error ? (
        <p className="mt-3 text-sm text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
