"use client";

import {
  AskMikeVoiceStatus,
  useAskMikeVoiceTalk,
} from "../AskMikeVoiceTalk";
import { voiceTalkCopy, type VoiceTalkState } from "../../lib/askMikeVoice";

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

export default function CrmFieldVoiceButton({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const voice = useAskMikeVoiceTalk({ value: value, onChange: onChange, enabled: true });
  const listening = voice.state === "listening";
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <button
        type="button"
        onClick={voice.toggle}
        disabled={voice.disabled}
        aria-label={voice.copy.aria}
        aria-pressed={listening}
        title={voice.hint}
        className={
          "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border px-3 text-sm " +
          (listening
            ? "border-m-accent bg-m-accent text-m-on-accent animate-pulse"
            : voice.state === "denied"
              ? "border-red-400/70 text-red-200"
              : "border-m-border text-m-text hover:text-white")
        }
      >
        <MicIcon listening={listening} />
        <span className="ml-2 hidden sm:inline">{voiceTalkCopy(voice.state as VoiceTalkState).label}</span>
      </button>
      <AskMikeVoiceStatus state={voice.state} hint={voice.hint} />
    </div>
  );
}
