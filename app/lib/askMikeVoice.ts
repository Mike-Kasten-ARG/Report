export type VoiceTalkState = "idle" | "listening" | "unsupported" | "denied";

export type SpeechWindow = {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
};

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export type SpeechResultRow = {
  isFinal: boolean;
  0?: { transcript?: string };
};

export type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<SpeechResultRow>;
};

export type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export function speechRecognitionCtor(win: SpeechWindow | null | undefined): SpeechRecognitionCtor | null {
  if (!win) return null;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function appendDictation(current: string, spoken: string): string {
  const left = String(current || "").replace(/\s+$/g, "");
  const right = String(spoken || "").replace(/^\s+|\s+$/g, "");
  if (!right) return String(current || "");
  if (!left) return right;
  return left + " " + right;
}

export function transcriptFromResults(
  results: ArrayLike<SpeechResultRow>,
  resultIndex: number
): { finalText: string; interimText: string } {
  let finalText = "";
  let interimText = "";
  const start = resultIndex >= 0 ? resultIndex : 0;
  for (let i = start; i < results.length; i++) {
    const row = results[i];
    const piece = String(row && row[0] && row[0].transcript ? row[0].transcript : "");
    if (row && row.isFinal) finalText += piece;
    else interimText += piece;
  }
  return { finalText: finalText, interimText: interimText };
}

export function isPermissionDeniedError(error: string): boolean {
  return error === "not-allowed" || error === "service-not-allowed";
}

export function voiceTalkCopy(state: VoiceTalkState): { label: string; hint: string; aria: string } {
  if (state === "listening") {
    return {
      label: "Stop",
      hint: "Listening… tap to stop",
      aria: "Stop voice dictation",
    };
  }
  if (state === "unsupported") {
    return {
      label: "Voice",
      hint: "Voice dictation is not available in this browser",
      aria: "Voice dictation not supported",
    };
  }
  if (state === "denied") {
    return {
      label: "Voice",
      hint: "Microphone blocked. Allow mic access in the browser, then try again.",
      aria: "Microphone permission denied",
    };
  }
  return {
    label: "Voice",
    hint: "Tap to dictate",
    aria: "Dictate with voice",
  };
}
