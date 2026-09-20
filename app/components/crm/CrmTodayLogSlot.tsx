"use client";

import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  CRM_FIELD_ACTIVITY_TYPES,
  localIsoDate,
  type CrmFieldActivityType,
} from "../../lib/crm/fieldPath";
import { logFieldActivity } from "../../lib/crm/fieldPathClient";

/**
 * Web Designer slot — <10s mobile quick-log.
 * Persist only via logFieldActivity({ accountId, opportunityId, type, body, followUpAt }).
 * Coder 5 owns Today list wiring; do not invent a second activity store.
 */
export type CrmTodayLogSlotProps = {
  accountId?: string;
  accountName?: string;
  opportunityId?: string;
  opportunityName?: string;
  followUpAt?: string;
  type?: CrmFieldActivityType;
  variant?: "inline" | "fab";
  autoOpen?: boolean;
  /** Full-width trigger in the phone action grid. */
  stretch?: boolean;
  onLogged?: () => void;
};

function typeLabel(type: CrmFieldActivityType): string {
  if (type === "call") return "Call";
  if (type === "email") return "Email";
  return "Note";
}

function submitLabel(type: CrmFieldActivityType): string {
  if (type === "call") return "Log call";
  if (type === "email") return "Log email";
  return "Log note";
}

function placeholder(type: CrmFieldActivityType): string {
  if (type === "call") return "Who, what, next?";
  if (type === "email") return "What did you send?";
  return "What happened?";
}

export default function CrmTodayLogSlot({
  accountId,
  accountName,
  opportunityId,
  opportunityName,
  followUpAt,
  type,
  variant,
  autoOpen,
  stretch,
  onLogged,
}: CrmTodayLogSlotProps) {
  const initialType = type === "email" || type === "note" || type === "call" ? type : "call";
  const [open, setOpen] = useState(Boolean(autoOpen));
  const [noteType, setNoteType] = useState<CrmFieldActivityType>(initialType);
  const [body, setBody] = useState("");
  const [due, setDue] = useState(followUpAt || localIsoDate());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [logged, setLogged] = useState(false);
  const hasTarget = Boolean(accountId || opportunityId);
  const targetName = opportunityName || accountName || "";
  const canSubmit = hasTarget && Boolean(body.trim()) && !busy;
  const isFab = variant === "fab";

  useEffect(
    function () {
      if (autoOpen) setOpen(true);
    },
    [autoOpen]
  );

  useEffect(
    function () {
      setNoteType(initialType);
      setDue(followUpAt || localIsoDate());
    },
    [followUpAt, initialType]
  );

  function close() {
    if (busy) return;
    setOpen(false);
    setError("");
  }

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    setError("");
    setLogged(false);
    const result = await logFieldActivity({
      accountId: accountId,
      opportunityId: opportunityId,
      entityName: targetName,
      type: noteType,
      body: body,
      followUpAt: due || followUpAt,
    });
    setBusy(false);
    if (!result.activity) {
      setError(result.error || "Failed to log activity");
      return;
    }
    setBody("");
    setLogged(true);
    if (onLogged) onLogged();
    window.setTimeout(function () {
      setLogged(false);
      setOpen(false);
    }, 700);
  }

  async function onFormSubmit(event: FormEvent) {
    event.preventDefault();
    await submit();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter") return;
    if (!(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    void submit();
  }

  return (
    <div
      data-crm-slot="today-quick-log"
      data-account-id={accountId || ""}
      data-opportunity-id={opportunityId || ""}
      data-follow-up-at={followUpAt || ""}
      data-type={type || "call"}
      data-variant={variant || "inline"}
      className={stretch && !isFab ? "min-w-0 w-full sm:w-auto" : undefined}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={function () {
          setOpen(true);
          setError("");
        }}
        className={
          isFab
            ? "inline-flex min-h-14 min-w-14 items-center justify-center rounded-full bg-m-accent px-5 text-base font-semibold text-m-on-accent shadow-lg shadow-black/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/70"
            : "ui-btn inline-flex min-h-11 items-center justify-center px-3 text-sm" +
              (stretch ? " w-full sm:w-auto" : "")
        }
      >
        {isFab ? "Log" : "Log"}
      </button>
      {open ? (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Quick log">
          <button
            type="button"
            className="absolute inset-0 bg-black/60"
            aria-label="Close quick log"
            onClick={close}
          />
          <form
            onSubmit={onFormSubmit}
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border border-m-border bg-m-card px-4 pt-4 shadow-2xl"
            style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-m-accent">Quick log</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white">
                  {targetName || (hasTarget ? "This stop" : "Pick a stop on Today")}
                </p>
              </div>
              <button type="button" className="ui-btn min-h-11 px-3 text-sm" onClick={close}>
                Close
              </button>
            </div>
            <div role="radiogroup" aria-label="Log type" className="mt-3 grid grid-cols-3 gap-1.5">
              {CRM_FIELD_ACTIVITY_TYPES.map(function (item) {
                const selected = item === noteType;
                return (
                  <button
                    key={item}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={busy}
                    onClick={function () {
                      setNoteType(item);
                    }}
                    className={
                      "min-h-12 rounded-xl border text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/60 " +
                      (selected
                        ? "border-m-accent bg-m-accent text-m-on-accent"
                        : "border-m-border bg-m-dark/70 text-white/85 hover:border-m-accent/50")
                    }
                  >
                    {typeLabel(item)}
                  </button>
                );
              })}
            </div>
            <label className="mt-3 block">
              <span className="sr-only">Note</span>
              <textarea
                value={body}
                rows={3}
                autoFocus
                enterKeyHint="send"
                disabled={busy || !hasTarget}
                placeholder={hasTarget ? placeholder(noteType) : "Open a stop, then log"}
                onChange={function (event) {
                  setBody(event.target.value);
                }}
                onKeyDown={onKeyDown}
                className="ui-input w-full resize-none text-base"
              />
            </label>
            <label className="mt-2 flex items-center gap-2 text-[11px] uppercase tracking-wide text-m-text-muted">
              Follow up
              <input
                type="date"
                value={due}
                disabled={busy}
                onChange={function (event) {
                  setDue(event.target.value);
                }}
                className="ui-input min-h-11 flex-1 normal-case tracking-normal"
              />
            </label>
            <button type="submit" disabled={!canSubmit} className="ui-btn-primary mt-3 min-h-12 w-full text-base">
              {busy ? "Saving…" : logged ? "Logged" : submitLabel(noteType)}
            </button>
            {error ? (
              <p className="mt-2 text-sm text-red-300" role="alert">
                {error}
              </p>
            ) : (
              <p className="mt-2 text-[11px] text-m-text-muted">⌘/Ctrl + Enter to send.</p>
            )}
          </form>
        </div>
      ) : null}
    </div>
  );
}
