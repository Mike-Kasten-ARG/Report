"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { shouldReplayVoiceRequest } from "../lib/askMikeVoice";
import { PROFILE_HREF } from "../lib/auth/profileHref";
import {
  noTenantMasterAskSendPreview,
  noTenantMasterDroppedTurnsNote,
} from "../lib/askSendToMe/historyPreview";

export { shouldReplayVoiceRequest, stepVoiceRequest } from "../lib/askMikeVoice";
export type { VoiceRequestState } from "../lib/askMikeVoice";

export type AskMikeSendHistoryTurn = {
  role: "user" | "assistant";
  content: string;
  tenantId?: string;
  salesman?: string;
  scopeKey?: string;
};

export const ASK_MIKE_SEND_NO_EMAIL_HINT = "Add your email in your profile / ask your admin";
export const ASK_MIKE_SEND_NO_ANSWER_HINT = "Ask a question first";

function conversationHasAnswer(hasAnswer: boolean) {
  return !!hasAnswer;
}

export function applySendToMeVoiceRequest(opts: {
  hasAnswer: boolean;
  hasEmail: boolean;
}): { openDialog: boolean; hint: string } {
  const ready = conversationHasAnswer(opts.hasAnswer) && !!opts.hasEmail;
  if (ready) return { openDialog: true, hint: "" };
  return {
    openDialog: false,
    hint: !opts.hasEmail ? ASK_MIKE_SEND_NO_EMAIL_HINT : ASK_MIKE_SEND_NO_ANSWER_HINT,
  };
}

export default function AskMikeSendToMe({
  surface,
  tenantId,
  isMaster = false,
  salesman,
  history,
  hasAnswer,
  openRequestId = 0,
  voiceRequestPending = false,
  onVoiceRequestConsumed,
}: {
  surface: "bi" | "crm" | "collections";
  tenantId?: string;
  isMaster?: boolean;
  salesman?: string;
  history: AskMikeSendHistoryTurn[];
  hasAnswer: boolean;
  openRequestId?: number;
  voiceRequestPending?: boolean;
  onVoiceRequestConsumed?: () => void;
}) {
  const [hasEmail, setHasEmail] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [voiceGateHint, setVoiceGateHint] = useState("");
  const lastHandledRequestIdRef = useRef(0);
  const emailLoadedRef = useRef(false);
  const hasEmailRef = useRef(false);
  const hasAnswerRef = useRef(hasAnswer);
  const openRequestIdRef = useRef(openRequestId);
  const pendingRef = useRef(!!voiceRequestPending);
  const onVoiceRequestConsumedRef = useRef(onVoiceRequestConsumed);
  hasAnswerRef.current = hasAnswer;
  hasEmailRef.current = hasEmail;
  openRequestIdRef.current = openRequestId;
  pendingRef.current = !!voiceRequestPending;
  onVoiceRequestConsumedRef.current = onVoiceRequestConsumed;

  function consumeVoiceRequest() {
    lastHandledRequestIdRef.current = openRequestIdRef.current;
    if (onVoiceRequestConsumedRef.current) onVoiceRequestConsumedRef.current();
  }

  function applyPendingVoiceRequest() {
    const requestId = openRequestIdRef.current;
    if (!emailLoadedRef.current) return;
    if (!shouldReplayVoiceRequest(requestId, lastHandledRequestIdRef.current, pendingRef.current)) return;
    lastHandledRequestIdRef.current = requestId;
    setError("");
    setToast("");
    const gate = applySendToMeVoiceRequest({
      hasAnswer: hasAnswerRef.current,
      hasEmail: hasEmailRef.current,
    });
    if (gate.openDialog) {
      setVoiceGateHint("");
      setOpen(true);
      return;
    }
    setOpen(false);
    setVoiceGateHint(gate.hint);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me/email")
      .then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, data: data };
        });
      })
      .then(function (out) {
        if (cancelled) return;
        emailLoadedRef.current = true;
        if (!out.ok) {
          setHasEmail(false);
          hasEmailRef.current = false;
          setMaskedEmail(null);
          applyPendingVoiceRequest();
          return;
        }
        const nextHasEmail = !!out.data.hasEmail;
        setHasEmail(nextHasEmail);
        hasEmailRef.current = nextHasEmail;
        setMaskedEmail(out.data.maskedEmail ? String(out.data.maskedEmail) : null);
        applyPendingVoiceRequest();
      })
      .catch(function () {
        if (!cancelled) {
          emailLoadedRef.current = true;
          setHasEmail(false);
          hasEmailRef.current = false;
          setMaskedEmail(null);
          applyPendingVoiceRequest();
        }
      });
    return function () {
      cancelled = true;
    };
  }, []);

  useEffect(function () {
    return function () {
      consumeVoiceRequest();
    };
  }, []);

  useEffect(
    function () {
      // exhaustive-deps exception: openRequestId-only. The gate must not run
      // until the email lookup has loaded (emailLoadedRef) and must ignore an
      // id already recorded in lastHandledRequestIdRef so a remount with a
      // stale openRequestId cannot flash the no-email hint. hasAnswer/hasEmail
      // are read from refs when applyPendingVoiceRequest actually evaluates.
      applyPendingVoiceRequest();
    },
    [openRequestId]
  );

  const ready = conversationHasAnswer(hasAnswer) && hasEmail;
  const hint = !hasEmail ? ASK_MIKE_SEND_NO_EMAIL_HINT : !hasAnswer ? "Ask a question first" : "";
  const noTenantMaster = !!isMaster && !String(tenantId || "").trim();
  const preview = noTenantMaster
    ? noTenantMasterAskSendPreview(history)
    : { kept: 0, dropped: 0, droppedNote: "", allDroppedHint: "" };

  async function send() {
    if (!ready || sending) return;
    setSending(true);
    setError("");
    setToast("");
    try {
      const params = new URLSearchParams();
      if (tenantId) params.set("tenant", tenantId);
      if (salesman && salesman !== "all") params.set("salesman", salesman);
      const qs = params.toString() ? "?" + params.toString() : "";
      const res = await fetch("/api/ask/send-to-me" + qs, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          surface: surface,
          history: history,
        }),
      });
      let data: { error?: string; maskedEmail?: string; dropped?: unknown } = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (res.status === 409) {
        setError(ASK_MIKE_SEND_NO_EMAIL_HINT);
        return;
      }
      if (res.status === 429) {
        setError("Too many emails. Try again later.");
        return;
      }
      if (res.status === 403) {
        setError("Ask Mike cannot email this conversation for this login.");
        return;
      }
      if (!res.ok) {
        setError(String(data.error || "Could not send this conversation."));
        return;
      }
      setOpen(false);
      let toastText = "Sent to your email";
      if (noTenantMaster) {
        const dropped = Number(data.dropped);
        const note = Number.isFinite(dropped)
          ? noTenantMasterDroppedTurnsNote(dropped)
          : preview.droppedNote;
        if (note) toastText = toastText + ". " + note;
      }
      setToast(toastText);
    } catch (e: any) {
      setError(e && e.message ? String(e.message) : "Could not send this conversation.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="relative max-sm:static">
      <button
        type="button"
        data-testid="ask-mike-send-to-me"
        disabled={!ready || sending}
        title={hint}
        onClick={() => {
          if (!ready || sending) return;
          setError("");
          setToast("");
          setOpen(true);
        }}
        className="ui-btn shrink-0 text-m-text hover:text-white disabled:opacity-50"
      >
        Send to me
      </button>
      {toast ? (
        <p className="absolute right-0 top-full z-10 mt-1 max-w-[18rem] text-[11px] leading-snug text-m-accent" data-testid="ask-mike-send-to-me-toast">
          {toast}
        </p>
      ) : null}
      {voiceGateHint && !open ? (
        voiceGateHint === ASK_MIKE_SEND_NO_EMAIL_HINT ? (
          <NoEmailHint
            className="absolute right-0 top-full z-10 mt-1 max-w-[16rem] text-[11px] leading-snug text-m-text-muted"
            testId="ask-mike-send-to-me-hint"
          />
        ) : (
          <p
            className="absolute right-0 top-full z-10 mt-1 max-w-[16rem] text-[11px] leading-snug text-m-text-muted"
            data-testid="ask-mike-send-to-me-hint"
            role="status"
          >
            {voiceGateHint}
          </p>
        )
      ) : null}
      {open ? (
        <div
          className="absolute right-0 top-full z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded border border-m-border bg-m-card p-3 shadow-none max-sm:left-4 max-sm:right-4 max-sm:w-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Send conversation to your email"
          data-testid="ask-mike-send-to-me-confirm"
        >
          <p className="text-xs text-m-text">
            Email this conversation to {maskedEmail || "your email"}?
          </p>
          {preview.droppedNote ? (
            <p className="mt-2 text-[11px] leading-snug text-m-text-muted" data-testid="ask-mike-send-to-me-dropped">
              {preview.droppedNote}
            </p>
          ) : null}
          {error || preview.allDroppedHint ? (
            error === ASK_MIKE_SEND_NO_EMAIL_HINT ? (
              <NoEmailHint className="mt-2 text-[11px] text-[#ffb4c6]" testId="ask-mike-send-to-me-error" />
            ) : (
              <p className="mt-2 text-[11px] text-[#ffb4c6]" data-testid="ask-mike-send-to-me-error">
                {error || preview.allDroppedHint}
              </p>
            )
          ) : null}
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              disabled={sending}
              onClick={() => {
                setOpen(false);
                consumeVoiceRequest();
              }}
              className="min-h-9 rounded border border-m-border px-3 text-[11px] text-m-text hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void send()}
              className="min-h-9 rounded bg-m-accent px-3 text-[11px] font-medium text-m-on-accent disabled:opacity-50"
            >
              {sending ? "Sending…" : "Send"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function NoEmailHint({
  className,
  testId,
}: {
  className?: string;
  testId?: string;
}) {
  return (
    <p className={className} data-testid={testId} role="status">
      Add your email in your{" "}
      <Link href={PROFILE_HREF} className="text-m-accent hover:underline">
        profile
      </Link>{" "}
      / ask your admin
    </p>
  );
}
