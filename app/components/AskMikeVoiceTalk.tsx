"use client";

import { useEffect, useRef, useState } from "react";
import {
  applyVoiceFinalTranscript,
  isPermissionDeniedError,
  speechRecognitionCtor,
  transcriptFromResults,
  voiceTalkCopy,
  type SpeechRecognitionLike,
  type SpeechWindow,
  type VoiceTalkState,
} from "../lib/askMikeVoice";

export function useAskMikeVoiceTalk({
  value,
  onChange,
  enabled,
  onSendToMe,
}: {
  value: string;
  onChange: (next: string) => void;
  enabled: boolean;
  onSendToMe?: (hit: { remainder: string; next: string }) => void;
}) {
  const [state, setState] = useState<VoiceTalkState>("idle");
  const [interim, setInterim] = useState("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onSendToMeRef = useRef(onSendToMe);
  const listeningRef = useRef(false);
  const wantListenRef = useRef(false);

  valueRef.current = value;
  onChangeRef.current = onChange;
  onSendToMeRef.current = onSendToMe;

  useEffect(function () {
    const Ctor = speechRecognitionCtor(typeof window === "undefined" ? null : (window as unknown as SpeechWindow));
    if (!Ctor) {
      setState("unsupported");
      return;
    }
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = (typeof navigator !== "undefined" && navigator.language) || "en-US";
    rec.onresult = function (event) {
      const out = transcriptFromResults(event.results, event.resultIndex);
      if (out.finalText) {
        const hit = applyVoiceFinalTranscript(valueRef.current, out.finalText);
        onChangeRef.current(hit.next);
        if (hit.isCommand && onSendToMeRef.current) {
          onSendToMeRef.current({ remainder: hit.remainder, next: hit.next });
        }
      }
      setInterim(out.interimText);
    };
    rec.onerror = function (event) {
      if (isPermissionDeniedError(event.error)) {
        wantListenRef.current = false;
        listeningRef.current = false;
        setInterim("");
        setState("denied");
      }
    };
    rec.onend = function () {
      listeningRef.current = false;
      if (wantListenRef.current && recRef.current) {
        try {
          rec.start();
          listeningRef.current = true;
          setState("listening");
          return;
        } catch {
          wantListenRef.current = false;
        }
      }
      setInterim("");
      setState(function (prev) {
        return prev === "denied" || prev === "unsupported" ? prev : "idle";
      });
    };
    recRef.current = rec;
    return function () {
      wantListenRef.current = false;
      listeningRef.current = false;
      try {
        rec.abort();
      } catch {
        /* ignore */
      }
      recRef.current = null;
    };
  }, []);

  useEffect(
    function () {
      if (enabled) return;
      wantListenRef.current = false;
      setInterim("");
      setState(function (prev) {
        return prev === "listening" ? "idle" : prev;
      });
      if (!recRef.current || !listeningRef.current) return;
      try {
        recRef.current.abort();
      } catch {
        /* ignore */
      }
      listeningRef.current = false;
    },
    [enabled]
  );

  function toggle() {
    if (state === "unsupported") return;
    const rec = recRef.current;
    if (!rec || !enabled) return;
    if (listeningRef.current || state === "listening") {
      wantListenRef.current = false;
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
      listeningRef.current = false;
      setInterim("");
      setState("idle");
      return;
    }
    wantListenRef.current = true;
    setInterim("");
    try {
      rec.start();
      listeningRef.current = true;
      setState("listening");
    } catch {
      wantListenRef.current = false;
      listeningRef.current = false;
      setState("idle");
    }
  }

  const copy = voiceTalkCopy(state);
  const hint = interim && state === "listening" ? interim : copy.hint;

  return {
    state: state,
    hint: hint,
    copy: copy,
    toggle: toggle,
    disabled: !enabled || state === "unsupported",
  };
}

function MicIcon({ listening }: { listening: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="9" y="3.5" width="6" height="11" rx="3" />
      <path d="M7 11.5a5 5 0 0 0 10 0" />
      <path d="M12 16.5v3.2" />
      <path d="M9 20.2h6" />
      {listening ? <circle cx="12" cy="9" r="1.4" fill="currentColor" stroke="none" /> : null}
    </svg>
  );
}

export function AskMikeVoiceStatus({
  state,
  hint,
}: {
  state: VoiceTalkState;
  hint: string;
}) {
  const tone =
    state === "listening"
      ? "text-m-accent"
      : state === "denied"
      ? "text-red-300"
      : "text-m-text-muted";
  return (
    <p
      className={"mb-2 min-w-0 max-w-full text-[11px] leading-snug break-words line-clamp-2 " + tone}
      role="status"
      aria-live="polite"
    >
      {hint}
    </p>
  );
}

export function AskMikeVoiceButton({
  state,
  aria,
  hint,
  disabled,
  onToggle,
}: {
  state: VoiceTalkState;
  aria: string;
  hint: string;
  disabled: boolean;
  onToggle: () => void;
}) {
  const listening = state === "listening";
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-label={aria}
      aria-pressed={listening}
      title={hint}
      className={
        "min-h-11 min-w-11 shrink-0 px-3 rounded border text-sm inline-flex items-center justify-center " +
        (listening
          ? "border-m-accent bg-m-accent text-m-on-accent animate-pulse"
          : state === "denied"
          ? "border-red-400/70 text-red-300"
          : "border-m-border text-m-text hover:border-m-accent/70 hover:text-m-text")
      }
    >
      <MicIcon listening={listening} />
      <span className="sr-only">{voiceTalkCopy(state).label}</span>
    </button>
  );
}

export default function AskMikeVoiceTalk({
  value,
  onChange,
  enabled,
  onSendToMe,
}: {
  value: string;
  onChange: (next: string) => void;
  enabled: boolean;
  onSendToMe?: (hit: { remainder: string; next: string }) => void;
}) {
  const voice = useAskMikeVoiceTalk({
    value: value,
    onChange: onChange,
    enabled: enabled,
    onSendToMe: onSendToMe,
  });
  return (
    <>
      <AskMikeVoiceStatus state={voice.state} hint={voice.hint} />
      <AskMikeVoiceButton
        state={voice.state}
        aria={voice.copy.aria}
        hint={voice.hint}
        disabled={voice.disabled}
        onToggle={voice.toggle}
      />
    </>
  );
}
