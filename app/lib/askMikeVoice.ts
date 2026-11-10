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

export type SendToMeCommand = {
  isCommand: boolean;
  remainder: string;
};

const SEND_TO_ME_PHRASES = [
  "send this to me",
  "email this to me",
  "send me this",
  "send it to me",
  "email me this",
];

const EMAIL_IN_SPEECH = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;

const QUESTION_STARTERS = [
  "why",
  "can",
  "could",
  "would",
  "will",
  "did",
  "do",
  "what",
  "how",
  "who",
  "when",
  "where",
  "which",
];

const QUESTION_FRAME_WORDS = new Set(
  QUESTION_STARTERS.concat([
    "i",
    "you",
    "he",
    "she",
    "it",
    "we",
    "they",
    "me",
    "him",
    "her",
    "us",
    "them",
    "my",
    "your",
    "his",
    "its",
    "our",
    "their",
    "one",
    "this",
    "that",
    "these",
    "those",
    "should",
    "shall",
    "may",
    "might",
    "must",
    "need",
    "ought",
    "have",
    "has",
    "had",
    "having",
    "be",
    "am",
    "is",
    "are",
    "was",
    "were",
    "being",
    "been",
    "get",
    "got",
    "not",
    "no",
    "never",
    "a",
    "an",
    "the",
    "to",
    "for",
    "of",
    "in",
    "on",
    "at",
    "by",
    "with",
    "from",
    "about",
    "if",
    "or",
    "and",
    "please",
  ])
);

function normalizeUtterance(text: string): string {
  return String(text || "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^a-z0-9@.'+\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[.!?'"]+$/g, "")
    .trim();
}

function stripTrailingPlease(normalized: string): string {
  return normalized.replace(/(?:\s+please)+$/g, "").trim();
}

const COMMAND_SEPARATOR = "[^A-Za-z0-9@.'+\\-]+";

function stripTrailingCommand(raw: string, phrase: string): string {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, COMMAND_SEPARATOR);
  const re = new RegExp(
    COMMAND_SEPARATOR + escaped + "(?:" + COMMAND_SEPARATOR + "please)*[\\s.!?,'\"]*$",
    "i"
  );
  return stripTrailingConnectives(raw.replace(re, ""));
}

function stripTrailingConnectives(raw: string): string {
  let s = String(raw || "").trim();
  const punct = /[\s,;:/=&]+$/;
  const connective = /(?:[\s,;:/=]*\s+)?(?:and\s+then|also|plus|then|and|&)[\s,;:/=]*$/i;
  for (;;) {
    let next = s.replace(punct, "").trim();
    next = next.replace(connective, "").trim().replace(punct, "").trim();
    if (/^please$/i.test(next)) next = "";
    if (next === s) return next;
    s = next;
  }
}

function tokenBase(token: string): string {
  let t = String(token || "").toLowerCase();
  if (t.endsWith("n't")) {
    t = t.slice(0, -3);
    if (t === "ca") t = "can";
    else if (t === "wo") t = "will";
    else if (t === "sha") t = "shall";
  }
  return t.replace(/'(s|re|ve|ll|d|m)$/i, "").replace(/'$/g, "");
}

function startsWithQuestionWord(normalized: string): boolean {
  const first = tokenBase(normalized.split(" ")[0] || "");
  for (let i = 0; i < QUESTION_STARTERS.length; i++) {
    if (first === QUESTION_STARTERS[i]) return true;
  }
  return false;
}

function remainderIsQuestionAboutSending(normalizedRemainder: string): boolean {
  if (!normalizedRemainder) return false;
  if (!startsWithQuestionWord(normalizedRemainder)) return false;
  const tokens = normalizedRemainder.split(" ");
  for (let i = 0; i < tokens.length; i++) {
    const base = tokenBase(tokens[i]);
    if (base && !QUESTION_FRAME_WORDS.has(base)) return false;
  }
  return true;
}

function hasTrailingSendToMePhrase(text: string): boolean {
  const normalized = stripTrailingPlease(normalizeUtterance(text));
  if (!normalized) return false;
  for (let i = 0; i < SEND_TO_ME_PHRASES.length; i++) {
    const phrase = SEND_TO_ME_PHRASES[i];
    if (normalized === phrase || normalized.endsWith(" " + phrase)) return true;
  }
  return false;
}

export function detectSendToMeCommand(text: string): SendToMeCommand {
  const raw = String(text || "");
  if (!raw.trim()) return { isCommand: false, remainder: "" };
  if (EMAIL_IN_SPEECH.test(raw)) return { isCommand: false, remainder: raw };
  if (raw.trim().endsWith("?")) return { isCommand: false, remainder: raw };

  const normalized = stripTrailingPlease(normalizeUtterance(raw));
  for (let i = 0; i < SEND_TO_ME_PHRASES.length; i++) {
    const phrase = SEND_TO_ME_PHRASES[i];
    if (normalized === phrase) return { isCommand: true, remainder: "" };
    if (normalized.endsWith(" " + phrase)) {
      const remainder = stripTrailingCommand(raw, phrase);
      if (
        startsWithQuestionWord(normalized) &&
        remainderIsQuestionAboutSending(stripTrailingPlease(normalizeUtterance(remainder)))
      ) {
        return { isCommand: false, remainder: raw };
      }
      return { isCommand: true, remainder: remainder };
    }
  }
  return { isCommand: false, remainder: raw };
}

export type VoiceFinalTranscript = {
  next: string;
  isCommand: boolean;
  remainder: string;
};

export function applyVoiceFinalTranscript(current: string, spoken: string): VoiceFinalTranscript {
  const spokenHit = detectSendToMeCommand(spoken);
  if (spokenHit.isCommand) {
    if (spokenHit.remainder) {
      return { next: spokenHit.remainder, isCommand: true, remainder: spokenHit.remainder };
    }
    return { next: stripTrailingConnectives(String(current || "")), isCommand: true, remainder: "" };
  }
  const combined = appendDictation(current, spoken);
  if (hasTrailingSendToMePhrase(spoken)) return { next: combined, isCommand: false, remainder: "" };
  const combinedHit = detectSendToMeCommand(combined);
  if (combinedHit.isCommand) {
    return { next: combinedHit.remainder, isCommand: true, remainder: combinedHit.remainder };
  }
  return { next: combined, isCommand: false, remainder: "" };
}

export type VoiceSendPlan = {
  action: "openConfirm" | "askThenConfirm";
  question: string;
  nextInput: string;
};

export function planVoiceSendToMe(opts: {
  remainder: string;
  nextInput: string;
  hasAnswer: boolean;
}): VoiceSendPlan {
  const question = String(opts.remainder || "").trim();
  if (question) {
    return { action: "askThenConfirm", question: question, nextInput: "" };
  }
  const leftover = String(opts.nextInput || "").trim();
  if (leftover && !opts.hasAnswer) {
    return { action: "askThenConfirm", question: leftover, nextInput: "" };
  }
  return { action: "openConfirm", question: "", nextInput: leftover };
}

export function shouldOpenSendToMeAfterAsk(opts: {
  pending: boolean;
  answerOk: boolean;
  cancelled?: boolean;
}): boolean {
  return !!opts.pending && !!opts.answerOk && !opts.cancelled;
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
    hint: "Tap to dictate. Say 'send this to me' to email this chat to yourself.",
    aria: "Dictate with voice",
  };
}

export type VoiceRequestState = {
  requestId: number;
  lastHandledId: number;
  pending: boolean;
};

export function shouldReplayVoiceRequest(
  requestId: number,
  lastHandledId: number,
  pending: boolean
): boolean {
  return !!pending && requestId > 0 && requestId !== lastHandledId;
}

export function stepVoiceRequest(
  state: VoiceRequestState,
  action: "voice" | "cancel" | "close" | "remount"
): VoiceRequestState & { openConfirm: boolean } {
  const next = {
    requestId: state.requestId,
    lastHandledId: state.lastHandledId,
    pending: state.pending,
  };
  if (action === "voice") {
    next.requestId = state.requestId + 1;
    next.pending = true;
  } else if (action === "cancel") {
    next.lastHandledId = state.requestId;
    next.pending = false;
  } else if (action === "close") {
    next.pending = false;
  } else {
    next.lastHandledId = 0;
  }
  const openConfirm = shouldReplayVoiceRequest(next.requestId, next.lastHandledId, next.pending);
  if (openConfirm) next.lastHandledId = next.requestId;
  return { requestId: next.requestId, lastHandledId: next.lastHandledId, pending: next.pending, openConfirm: openConfirm };
}
