"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import LetterDocumentPreview from "./LetterDocumentPreview";
import {
  fetchLetterhead,
  removeLetterheadLogo,
  saveLetterheadLogoUrl,
  saveLetterheadSender,
  uploadLetterheadLogo,
  type LetterheadPayload,
} from "../../lib/collections/letterheadClient";
import { LETTERHEAD_SENDER_MAX } from "../../lib/collections/letterhead";
import { DEMO_COMPANY_NAME } from "../../lib/demo/overlay";
import { useDemoMode } from "../../lib/demo/useDemoMode";
import { apiUiErrorText } from "../../lib/http/publicErrorMessage";

export default function LetterheadSettingsForm() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [settings, setSettings] = useState<LetterheadPayload>({
    senderName: "",
    logoUrl: null,
    updatedAt: null,
    updatedBy: null,
  });
  const [sender, setSender] = useState("");
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"save" | "upload" | "url" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const { enabled: demoMode, allowed: canToggleDemo } = useDemoMode();

  useEffect(function () {
    let cancelled = false;
    fetchLetterhead().then(function (result) {
      if (cancelled) return;
      setSettings(result.settings);
      setSender(result.settings.senderName);
      setLoading(false);
      if (result.status === 401) setError("Unauthorized");
      else if (result.status === 403) setError("Master Collections access required. Select a tenant.");
      else if (result.error) setError(apiUiErrorText(result.error, result.status));
    });
    return function () {
      cancelled = true;
    };
  }, []);

  function applySaved(next: LetterheadPayload, message: string) {
    setSettings(next);
    setSender(next.senderName);
    setFlash(message);
    setError(null);
  }

  async function onSaveSender(event: FormEvent) {
    event.preventDefault();
    if (demoMode) return;
    setBusy("save");
    setFlash(null);
    const result = await saveLetterheadSender(sender);
    setBusy(null);
    if (result.error) {
      setError(apiUiErrorText(result.error, result.status));
      return;
    }
    applySaved(result.settings, "Saved sender company " + result.settings.senderName + ".");
  }

  async function onFile(file: File | null) {
    if (!file) return;
    setBusy("upload");
    setFlash(null);
    const result = await uploadLetterheadLogo(sender, file);
    setBusy(null);
    if (result.error) {
      setError(apiUiErrorText(result.error, result.status));
      return;
    }
    setUrl("");
    applySaved(result.settings, "Uploaded company letterhead logo.");
  }

  async function onSaveUrl() {
    setBusy("url");
    setFlash(null);
    const result = await saveLetterheadLogoUrl(sender, url);
    setBusy(null);
    if (result.error) {
      setError(apiUiErrorText(result.error, result.status));
      return;
    }
    setUrl("");
    applySaved(result.settings, "Saved letterhead image URL.");
  }

  async function onRemove() {
    setBusy("remove");
    setFlash(null);
    const result = await removeLetterheadLogo();
    setBusy(null);
    if (result.error) {
      setError(apiUiErrorText(result.error, result.status));
      return;
    }
    applySaved(result.settings, "Removed company letterhead logo. Letters still print.");
  }

  return (
    <section className="doc-form p-5 sm:p-6" data-collections-slot="document-letterhead">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(16rem,20rem)]">
        <form onSubmit={onSaveSender} className="space-y-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-m-accent-2">Letterhead</p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">Company sender &amp; logo</h2>
            <p className="mt-2 text-sm leading-relaxed text-m-text-muted">
              This is the document letterhead — who is sending the collection letter. Distinct from per-customer logos
              on the customer drawer.
            </p>
            {demoMode ? (
              <p className="mt-2 text-sm text-amber-200" data-testid="demo-letterhead-lock">
                Demo Mode shows {DEMO_COMPANY_NAME}.
                {canToggleDemo ? " Turn Demo off to edit the real sender." : ""}
              </p>
            ) : null}
          </div>

          <label className="block">
            <span className="doc-label">
              Company sending the letter <span className="text-m-accent">*</span>
            </span>
            <input
              className="doc-input"
              required
              maxLength={LETTERHEAD_SENDER_MAX}
              placeholder="Y&B"
              autoComplete="organization"
              disabled={demoMode}
              value={demoMode ? DEMO_COMPANY_NAME : sender}
              onChange={function (event) {
                setSender(event.target.value);
              }}
            />
            <span className="mt-1.5 block text-xs text-m-text-muted">
              {demoMode
                ? "Legal or trading name printed with the logo. Required to save."
                : "Legal or trading name printed with the logo (e.g. Y&B). Required to save."}
            </span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button type="submit" className="ui-btn-primary" disabled={!!busy || loading || demoMode}>
              {busy === "save" ? "Saving…" : "Save sender"}
            </button>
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
              className="ui-btn px-3"
              disabled={!!busy || loading || demoMode || !sender.trim()}
              onClick={function () {
                if (inputRef.current) inputRef.current.click();
              }}
            >
              {busy === "upload" ? "Uploading…" : settings.logoUrl ? "Replace logo" : "Upload logo"}
            </button>
            {settings.logoUrl ? (
              <button type="button" className="ui-btn px-3" disabled={!!busy || demoMode} onClick={onRemove}>
                {busy === "remove" ? "Removing…" : "Remove logo"}
              </button>
            ) : null}
          </div>

          <label className="block">
            <span className="doc-label">Or paste an https image URL</span>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                className="doc-input"
                value={url}
                onChange={function (event) {
                  setUrl(event.target.value);
                }}
                placeholder="https://…"
                inputMode="url"
                autoComplete="off"
              />
              <button
                type="button"
                className="ui-btn shrink-0 px-3"
                disabled={!!busy || demoMode || !url.trim() || !sender.trim()}
                onClick={onSaveUrl}
              >
                {busy === "url" ? "Saving…" : "Save URL"}
              </button>
            </div>
          </label>

          {flash ? (
            <p className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 text-sm text-emerald-200" role="status">
              {flash}
            </p>
          ) : null}
          {error ? (
            <p className="text-sm text-rose-300" role="alert">
              {error}
            </p>
          ) : null}
        </form>

        <div className="doc-form-section">
          <p className="doc-label">Print preview</p>
          {loading ? (
            <p className="text-sm text-m-text-muted">Loading letterhead…</p>
          ) : (
            <LetterDocumentPreview
              senderName={sender}
              logoUrl={settings.logoUrl}
              typeName="Past due"
              subject="Past due notice — open invoices"
            />
          )}
          <p className="mt-3 text-xs leading-relaxed text-m-text-muted">
            PNG or JPEG, 400 KB or smaller. Company logo prints top-left; customer logos stay on the Letters drawer
            (top-right). Grays and rules stay readable in black-and-white.
          </p>
        </div>
      </div>
    </section>
  );
}
