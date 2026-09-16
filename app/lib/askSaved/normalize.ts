import { ASK_SAVED_NAME_MAX, ASK_SAVED_PROMPT_MAX, type SavedPrompt, type SavedPromptMode } from "./types";

export function normalizeMode(value: unknown): SavedPromptMode {
  const raw = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  if (raw === "predict") return "Predict";
  return "normal";
}

export function isPredictMode(mode: SavedPromptMode): boolean {
  return mode === "Predict";
}

export function modeFromAskUi(mode: "ask" | "predict"): SavedPromptMode {
  return mode === "predict" ? "Predict" : "normal";
}

export function askUiFromMode(mode: SavedPromptMode): "ask" | "predict" {
  return mode === "Predict" ? "predict" : "ask";
}

export function normalizeName(value: unknown, fallbackPrompt?: string): string {
  const name = String(value == null ? "" : value)
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, ASK_SAVED_NAME_MAX);
  if (name) return name;
  const fromPrompt = String(fallbackPrompt || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 40);
  return fromPrompt || "Untitled prompt";
}

export function normalizePrompt(value: unknown): string {
  return String(value == null ? "" : value)
    .trim()
    .slice(0, ASK_SAVED_PROMPT_MAX);
}

export function requirePrompt(value: unknown): string {
  const prompt = normalizePrompt(value);
  if (!prompt) throw new Error("Prompt text is required");
  return prompt;
}

function stampMs(value: unknown): number {
  const ms = Date.parse(String(value || ""));
  return Number.isFinite(ms) ? ms : 0;
}

/** Pinned first, then most recently used, then most recently updated. */
export function compareSavedPrompts(
  a: Pick<SavedPrompt, "pinned" | "lastUsedAt" | "updatedAt">,
  b: Pick<SavedPrompt, "pinned" | "lastUsedAt" | "updatedAt">
): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  const used = stampMs(b.lastUsedAt) - stampMs(a.lastUsedAt);
  if (used) return used;
  return stampMs(b.updatedAt) - stampMs(a.updatedAt);
}

export function sortSavedPrompts<T extends Pick<SavedPrompt, "pinned" | "lastUsedAt" | "updatedAt">>(items: T[]): T[] {
  return items.slice().sort(compareSavedPrompts);
}
