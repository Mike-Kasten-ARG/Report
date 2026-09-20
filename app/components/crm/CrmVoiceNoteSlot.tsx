"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  appendDictation,
  isPermissionDeniedError,
  speechRecognitionCtor,
  transcriptFromResults,
  type SpeechRecognitionLike,
  type SpeechWindow,
} from "../../lib/askMikeVoice";
import { CRM_VOICE_NOTE_SUBJECT, voiceNoteBody } from "../../lib/crm/fieldSales";
import { flushFieldSalesQueue, persistFieldSalesWrite } from "../../lib/crm/fieldSalesClient";

export type CrmVoiceNoteSlotProps = {
  accountId?: string;
  accountName?: string;
  opportunityId?: string;
  opportunityName?: string;
  onLogged?: () => void;
};

export default function CrmVoiceNoteSlot({
  accountId,
  accountName,
  opportunityId,
  opportunityName,
  onLogged,
}: CrmVoiceNoteSlotProps) {
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [body, setBody] = useState("");
  const [interim, setInterim] = useState("");
  const [hint, setHint] = useState("");
  const [startedAt, setStartedAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const hasTarget = Boolean(accountId || opportunityId);
  const targetName = opportunityName || accountName || "This stop";
  const canSubmit = hasTarget && Boolean(body.trim()) && !busy;

  useEffect(
    function () {
      if (!open) return;
      void flushFieldSalesQueue();
    },
    [open]
  );

  useEffect(function () {
    function onOnline() {
      void flushFieldSalesQueue();
    }
    if (typeof window === "undefined") return;
    window.addEventListener("online", onOnline);
    return function () {
      window.removeEventListener("online", onOnline);
    };
  }, []);

  function close() {
    if (busy) return;
    stopListen();
    setOpen(false);
    setError("");
  }

  function stopListen() {
    const rec = recRef.current;
    recRef.current = null;
    setListening(false);
    setInterim("");
    if (rec) {
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    }
  }

  function startListen() {
    const Ctor = speechRecognitionCtor(typeof window === "undefined" ? null : (window as unknown as SpeechWindow));
    if (!Ctor) {
      setHint("Voice dictation is not on this browser. Type the note, then save.");
      return;
    }
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = (typeof navigator !== "undefined" && navigator.language) || "en-US";
    rec.onresult = function (event) {
      const out = transcriptFromResults(event.results, event.resultIndex);
      if (out.finalText) setBody(function (prev) {
        return appendDictation(prev, out.finalText);
      });
      setInterim(out.interimText);
    };
    rec.onerror = function (event) {
      if (isPermissionDeniedError(event.error)) {
        setHint("Microphone blocked. Allow mic access, or type the note.");
        stopListen();
      }
    };
    rec.onend = function () {
      setListening(false);
      setInterim("");
    };
    try {
      rec.start();
      recRef.current = rec;
      setListening(true);
      setStartedAt(Date.now());
      setHint("Listening… tap Stop when you are done.");
    } catch {
      setHint("Could not start the microphone. Type the note.");
    }
  }

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    setError("");
    setSaved("");
    const seconds = startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 1000)) : 0;
    const result = await persistFieldSalesWrite({
      kind: "voice",
      accountId: accountId,
      accountName: accountName,
      opportunityId: opportunityId,
      opportunityName: opportunityName,
      type: "note",
      subject: CRM_VOICE_NOTE_SUBJECT,
      body: voiceNoteBody(body, seconds),
    });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setBody("");
    setSaved(result.queued ? "Saved on this phone. It will post when you are back online." : "Voice note logged");
    if (onLogged && !result.queued) onLogged();
    window.setTimeout(function () {
      setSaved("");
      setOpen(false);
    }, 800);
  }

  async function onFormSubmit(event: FormEvent) {
    event.preventDefault();
    stopListen();
    await submit();
  }

  return (
    <div data-crm-slot="field-voice-note" data-account-id={accountId || ""} data-opportunity-id={opportunityId || ""}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={function () {
          setOpen(true);
          setError("");
        }}
        className="ui-btn inline-flex min-h-11 items-center justify-center px-3 text-sm"
      >
        Voice
      </button>
      {open ? (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Voice note">
          <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close voice note" onClick={close} />
          <form
            onSubmit={onFormSubmit}
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border border-m-border bg-m-card px-4 pt-4 shadow-2xl"
            style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-m-accent">Voice note</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white">{targetName}</p>
              </div>
              <button type="button" className="ui-btn min-h-11 px-3 text-sm" onClick={close}>
                Close
              </button>
            </div>
            <button
              type="button"
              onClick={function () {
                if (listening) stopListen();
                else startListen();
              }}
              className={
                "mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-base font-semibold " +
                (listening ? "bg-red-400 text-black" : "bg-m-accent text-m-on-accent")
              }
            >
              {listening ? "Stop" : "Start voice"}
            </button>
            <label className="mt-3 block">
              <span className="sr-only">Voice note</span>
              <textarea
                value={body + (interim ? (body ? " " : "") + interim : "")}
                rows={4}
                disabled={busy || !hasTarget}
                placeholder={hasTarget ? "Speak or type what just happened…" : "Open a stop, then record"}
                onChange={function (event) {
                  if (listening) return;
                  setBody(event.target.value);
                }}
                className="ui-input w-full resize-none text-base"
              />
            </label>
            <button type="submit" disabled={!canSubmit} className="ui-btn-primary mt-3 min-h-12 w-full text-base">
              {busy ? "Saving…" : saved ? saved : "Save voice note"}
            </button>
            {error ? (
              <p className="mt-2 text-sm text-red-300" role="alert">
                {error}
              </p>
            ) : (
              <p className="mt-2 text-[11px] text-m-text-muted">
                {hint || "Lands on the account activity. If you are offline, it waits on this phone."}
              </p>
            )}
          </form>
        </div>
      ) : null}
    </div>
  );
}
