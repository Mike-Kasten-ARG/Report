import { logMaskedSetupError, todoSetupMessage } from "../auth/setupHttpCopy";
import { isPredictMode } from "../askSaved/normalize";
import type { SavedPromptMode } from "../askSaved/types";
import { isUuid } from "../askSaved/ids";
import { GL_ROLE_DENIED } from "../glAccess";
import { INTERNAL_ERROR_MESSAGE } from "../http/publicErrorMessage";
import { PICK_ONE_COMPANY, PICK_ONE_TENANT } from "../tenantScopeConstants";

export const CUSTOM_BRIEF_PROMPT_MAX = 5;
export const CUSTOM_BRIEF_PATH = "/executive-overview/custom";
export const MORNING_BRIEF_PATH = "/executive-overview";
export const CUSTOM_BRIEF_TIMEZONE = "America/New_York";
export const CUSTOM_BRIEF_ASK_PUBLIC = "Ask Mike could not answer this prompt.";
export const CUSTOM_BRIEF_EMAIL_PUBLIC = "Could not load Custom Brief this morning.";

const CUSTOM_BRIEF_ASK_ALLOWLIST = new Set([
  CUSTOM_BRIEF_ASK_PUBLIC,
  "Ask Mike failed",
  "Ask a question first.",
  "This Ask Mike saved prompt is no longer available.",
  "No response from Mike",
  "Forbidden",
  "Unauthorized",
  "CRM is not available for this login.",
  PICK_ONE_TENANT,
  PICK_ONE_COMPANY,
  GL_ROLE_DENIED,
  INTERNAL_ERROR_MESSAGE,
  "Ask Mike has no OpenAI credentials.",
]);

/** Section/email copy: known Ask strings pass through; SQL/unknown become generic. */
export function publicCustomBriefAskError(raw: unknown): string {
  const text = String(raw == null ? "" : raw).trim();
  if (!text) return CUSTOM_BRIEF_ASK_PUBLIC;
  if (CUSTOM_BRIEF_ASK_ALLOWLIST.has(text)) return text;
  if (text.indexOf("Ask Mike has no OpenAI credentials.") === 0) return "Ask Mike has no OpenAI credentials.";
  return CUSTOM_BRIEF_ASK_PUBLIC;
}

export function customBriefEmailFailureSection(e?: unknown): {
  title: string;
  summary: string;
  href: string;
  bullets: string[];
} {
  logMaskedSetupError("briefing/custom-brief-email", e);
  return {
    title: "Custom Brief",
    summary: CUSTOM_BRIEF_EMAIL_PUBLIC,
    href: CUSTOM_BRIEF_PATH,
    bullets: [],
  };
}

export type CustomBriefConfig = {
  customBriefEnabled: boolean;
  customBriefPromptIds: string[];
  customBriefUserId: string | null;
};

function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function defaultCustomBriefConfig(): CustomBriefConfig {
  return {
    customBriefEnabled: false,
    customBriefPromptIds: [],
    customBriefUserId: null,
  };
}

export function normalizeCustomBriefPromptIds(value: unknown): string[] {
  const raw = parseJsonArray(value);
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const id = String(raw[i] || "").trim();
    if (!isUuid(id) || seen[id]) continue;
    seen[id] = true;
    out.push(id);
    if (out.length >= CUSTOM_BRIEF_PROMPT_MAX) break;
  }
  return out;
}

export type CustomBriefEmptyReason = "disabled" | "no_prompts";

export function customBriefEmptyReason(enabled: boolean, promptIds: unknown): CustomBriefEmptyReason | null {
  if (!enabled) return "disabled";
  if (!normalizeCustomBriefPromptIds(promptIds).length) return "no_prompts";
  return null;
}

export function addCustomBriefPromptId(ids: unknown, id: string): string[] {
  const current = normalizeCustomBriefPromptIds(ids);
  const next = String(id || "").trim();
  if (!isUuid(next)) return current;
  for (let i = 0; i < current.length; i++) {
    if (current[i] === next) return current;
  }
  if (current.length >= CUSTOM_BRIEF_PROMPT_MAX) return current;
  return current.concat([next]);
}

export function removeCustomBriefPromptId(ids: unknown, id: string): string[] {
  const current = normalizeCustomBriefPromptIds(ids);
  const out: string[] = [];
  for (let i = 0; i < current.length; i++) {
    if (current[i] !== id) out.push(current[i]);
  }
  return out;
}

export function moveCustomBriefPromptId(ids: unknown, id: string, delta: number): string[] {
  const current = normalizeCustomBriefPromptIds(ids);
  let idx = -1;
  for (let i = 0; i < current.length; i++) {
    if (current[i] === id) {
      idx = i;
      break;
    }
  }
  if (idx < 0) return current;
  const target = idx + delta;
  if (target < 0 || target >= current.length) return current;
  const out = current.slice();
  const swapped = out[idx];
  out[idx] = out[target];
  out[target] = swapped;
  return out;
}

export type CustomBriefPickerRow = {
  id: string;
  name: string;
  prompt: string;
  mode: string;
  missing: boolean;
};

function pickerRowFrom(row: {
  id?: string;
  name?: string;
  prompt?: string;
  mode?: string;
  missing?: boolean;
}): CustomBriefPickerRow | null {
  const id = String((row && row.id) || "").trim();
  if (!id) return null;
  return {
    id: id,
    name: String((row && row.name) || "Saved prompt"),
    prompt: String((row && row.prompt) || ""),
    mode: String((row && row.mode) || "normal"),
    missing: !!(row && row.missing),
  };
}

export function customBriefSelectedRows(
  selectedIds: unknown,
  saved: { id: string; name?: string; prompt?: string; mode?: string; missing?: boolean }[],
  resolved?: { id: string; name?: string; prompt?: string; mode?: string; missing?: boolean }[]
): CustomBriefPickerRow[] {
  const ids = normalizeCustomBriefPromptIds(selectedIds);
  const byId: Record<string, CustomBriefPickerRow> = {};
  const resolvedRows = resolved || [];
  for (let i = 0; i < resolvedRows.length; i++) {
    const row = pickerRowFrom(resolvedRows[i]);
    if (row) byId[row.id] = row;
  }
  for (let i = 0; i < saved.length; i++) {
    const row = pickerRowFrom({ ...saved[i], missing: false });
    if (row) byId[row.id] = row;
  }
  const out: CustomBriefPickerRow[] = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    out.push(byId[id] || { id: id, name: "Saved prompt", prompt: "", mode: "normal", missing: true });
  }
  return out;
}

export function customBriefAvailableRows(
  selectedIds: unknown,
  saved: { id: string; name?: string; prompt?: string; mode?: string }[]
): CustomBriefPickerRow[] {
  const selected = normalizeCustomBriefPromptIds(selectedIds);
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < selected.length; i++) seen[selected[i]] = true;
  const out: CustomBriefPickerRow[] = [];
  for (let i = 0; i < saved.length; i++) {
    const row = pickerRowFrom(saved[i]);
    if (!row || seen[row.id]) continue;
    out.push(row);
  }
  return out;
}

export function normalizeCustomBriefUserId(value: unknown): string | null {
  const id = String(value == null ? "" : value)
    .trim()
    .slice(0, 80);
  return id || null;
}

function boolish(value: unknown, fallback: boolean) {
  if (value === true || value === "t" || value === "true") return true;
  if (value === false || value === "f" || value === "false") return false;
  return fallback;
}

export function pickCustomBriefFromRow(row: any): CustomBriefConfig {
  if (!row) return defaultCustomBriefConfig();
  const hasEnabled = Object.prototype.hasOwnProperty.call(row, "custom_brief_enabled");
  const hasIds = Object.prototype.hasOwnProperty.call(row, "custom_brief_prompt_ids");
  const hasUser = Object.prototype.hasOwnProperty.call(row, "custom_brief_user_id");
  if (!hasEnabled && !hasIds && !hasUser) return defaultCustomBriefConfig();
  return {
    customBriefEnabled: boolish(row.custom_brief_enabled, false),
    customBriefPromptIds: normalizeCustomBriefPromptIds(row.custom_brief_prompt_ids),
    customBriefUserId: normalizeCustomBriefUserId(row.custom_brief_user_id),
  };
}

export function customBriefNeedsColumns(patch: Partial<CustomBriefConfig>) {
  if (patch.customBriefEnabled) return true;
  if (patch.customBriefPromptIds && patch.customBriefPromptIds.length) return true;
  if (patch.customBriefUserId) return true;
  return false;
}

export function customBriefAsOf(now?: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CUSTOM_BRIEF_TIMEZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
  }).formatToParts(now || new Date());
  const map: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) map[parts[i].type] = parts[i].value;
  return (map.month || "") + " " + (map.day || "") + ", " + (map.year || "");
}

export function isMissingColumn(e: unknown) {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return (
    msg.indexOf("does not exist") >= 0 ||
    msg.indexOf("undefined column") >= 0 ||
    msg.indexOf("undefined table") >= 0
  );
}

export const CUSTOM_BRIEF_SETUP_TODO =
  "TODO(backend): add Custom Brief columns on public.morning_brief_settings as the database owner " +
  "(see app/lib/briefing/custom-brief.sql). Request paths probe and do not ALTER.";

export const CUSTOM_BRIEF_SETUP_PUBLIC =
  "Custom Brief isn't available yet. An administrator needs to finish setup.";

export function customBriefDbSetupError(e?: unknown) {
  const msg = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "";
  return todoSetupMessage(msg, CUSTOM_BRIEF_SETUP_TODO);
}

export type CustomBriefPromptMeta = {
  id: string;
  name: string;
  prompt: string;
  mode: SavedPromptMode;
  missing: boolean;
};

export type CustomBriefLink = { label: string; href?: string; metric?: string };

export type CustomBriefSection = {
  id: string;
  name: string;
  prompt: string;
  mode: SavedPromptMode;
  predict: boolean;
  answer: string | null;
  sources: CustomBriefLink[];
  nextSteps: CustomBriefLink[];
  error: string | null;
};

export function sectionFromMissingPrompt(meta: CustomBriefPromptMeta): CustomBriefSection {
  return {
    id: meta.id,
    name: meta.name || "Saved prompt",
    prompt: meta.prompt,
    mode: meta.mode,
    predict: isPredictMode(meta.mode),
    answer: null,
    sources: [],
    nextSteps: [],
    error: "This Ask Mike saved prompt is no longer available.",
  };
}

export function sectionFromAskError(meta: CustomBriefPromptMeta, error: string): CustomBriefSection {
  return {
    id: meta.id,
    name: meta.name,
    prompt: meta.prompt,
    mode: meta.mode,
    predict: isPredictMode(meta.mode),
    answer: null,
    sources: [],
    nextSteps: [],
    error: publicCustomBriefAskError(error),
  };
}

export function customBriefSectionsToEmail(sections: CustomBriefSection[]): {
  title: string;
  summary: string;
  href: string;
  bullets: string[];
}[] {
  const out: { title: string; summary: string; href: string; bullets: string[] }[] = [];
  for (let i = 0; i < sections.length; i++) {
    const row = sections[i];
    const bullets: string[] = [];
    if (row.prompt) bullets.push(row.prompt);
    for (let s = 0; s < row.sources.length && bullets.length < 4; s++) {
      bullets.push(row.sources[s].label);
    }
    out.push({
      title: "Custom Brief · " + row.name + (row.predict ? " · Predict" : ""),
      summary: row.error
        ? "Could not load this prompt: " + publicCustomBriefAskError(row.error)
        : row.answer || "Mike did not return an answer.",
      href: CUSTOM_BRIEF_PATH,
      bullets: bullets,
    });
  }
  return out;
}
