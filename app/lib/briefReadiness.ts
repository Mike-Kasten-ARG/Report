import { finiteNumberOrNull } from "./executiveExceptions";

/**
 * Morning Brief progressive / cached payloads must not treat missing inputs as
 * empty or zero. Each conclusion waits for its own section to be ready.
 */

export type BriefSectionId =
  | "arOverdue"
  | "exceptions"
  | "health"
  | "growth"
  | "forecasts"
  | "collections";

export type BriefSectionState = "pending" | "ready" | "error" | "unavailable";

export type BriefSections = Partial<Record<BriefSectionId, BriefSectionState>>;

export const BRIEF_SECTION_IDS: BriefSectionId[] = [
  "arOverdue",
  "exceptions",
  "health",
  "growth",
  "forecasts",
  "collections",
];

export const BRIEF_REASSURING_PLACEHOLDERS = [
  "no exceptions",
  "no exceptions on the books",
  "100% ahead",
  "100.0% ahead",
  "$0 overdue",
  "0.0%",
  "healthy",
  "no forecast signal from the current books",
  "no single fire",
];

const CORE_PENDING: BriefSections = {
  arOverdue: "pending",
  exceptions: "pending",
  health: "pending",
  growth: "pending",
  forecasts: "pending",
  collections: "pending",
};

function hasOwn(obj: any, key: string) {
  return !!(obj && Object.prototype.hasOwnProperty.call(obj, key));
}

export function isReassuringPlaceholder(text: unknown): boolean {
  const lower = String(text || "").trim().toLowerCase();
  if (!lower) return false;
  for (let i = 0; i < BRIEF_REASSURING_PLACEHOLDERS.length; i++) {
    if (lower.indexOf(BRIEF_REASSURING_PLACEHOLDERS[i]) >= 0) return true;
  }
  return false;
}

export function briefSectionsOf(data: any): BriefSections {
  const raw = data && data.sections && typeof data.sections === "object" ? data.sections : {};
  const out: BriefSections = {};
  for (let i = 0; i < BRIEF_SECTION_IDS.length; i++) {
    const id = BRIEF_SECTION_IDS[i];
    const value = raw[id];
    if (value === "pending" || value === "ready" || value === "error" || value === "unavailable") {
      out[id] = value;
    }
  }
  return out;
}

function inferArOverdueState(data: any): BriefSectionState {
  if (data && data.arOverdueError) return "error";
  if (data && data.arOverdueReady === true && finiteNumberOrNull(data.arOverdue) != null) return "ready";
  if (data && data.arOverdueReady === false) return data.arOverdueError ? "error" : "pending";
  const sections = briefSectionsOf(data);
  if (sections.arOverdue) return sections.arOverdue;
  if (data && data.partial === "core" && (data.arOverdue == null || data.arOverdue === 0) && data.arOverdueReady !== true) {
    return "pending";
  }
  if (finiteNumberOrNull(data && data.arOverdue) != null && (data.partial === "full" || data.arOverdueReady === true)) {
    return "ready";
  }
  if (finiteNumberOrNull(data && data.arOverdue) != null && data && data.partial !== "core") return "ready";
  return "pending";
}

function inferGrowthState(data: any): BriefSectionState {
  const sections = briefSectionsOf(data);
  if (sections.growth) return sections.growth;
  if (hasOwn(data, "lytd") && finiteNumberOrNull(data.lytd) != null) return "ready";
  return "pending";
}

function inferExceptionsState(data: any, extras?: { filling?: boolean; slicesFailed?: boolean }): BriefSectionState {
  if (extras && extras.slicesFailed) return "error";
  if (data && data.exceptionsError) return "error";
  if (data && data.exceptionsReady === true) return "ready";
  if (data && data.exceptionsReady === false) return extras && extras.slicesFailed ? "error" : "pending";
  const sections = briefSectionsOf(data);
  if (sections.exceptions) return sections.exceptions;
  if (data && data.partial === "full" && extras && extras.filling === false) return "ready";
  return "pending";
}

function inferHealthState(data: any, extras?: { filling?: boolean; slicesFailed?: boolean }): BriefSectionState {
  if (extras && extras.slicesFailed) return "unavailable";
  const sections = briefSectionsOf(data);
  if (sections.health) return sections.health;
  const exceptions = inferExceptionsState(data, extras);
  const growth = inferGrowthState(data);
  if (exceptions === "ready" && (growth === "ready" || (data && data.gradeScore != null))) return "ready";
  return "pending";
}

function inferForecastsState(data: any, extras?: { filling?: boolean; slicesFailed?: boolean }): BriefSectionState {
  if (extras && extras.slicesFailed) return "unavailable";
  if (data && data.forecastsReady === true) return "ready";
  const sections = briefSectionsOf(data);
  if (sections.forecasts) return sections.forecasts;
  if (Array.isArray(data && data.predictionGroups) && data.partial === "full") return "ready";
  return "pending";
}

function inferCollectionsState(data: any, extras?: { filling?: boolean; slicesFailed?: boolean }): BriefSectionState {
  const ar = inferArOverdueState(data);
  if (ar === "error") return "error";
  if (ar === "ready") return "ready";
  const forecasts = inferForecastsState(data, extras);
  if (forecasts === "unavailable" || forecasts === "error") return forecasts;
  return "pending";
}

export function briefSectionState(
  data: any,
  id: BriefSectionId,
  extras?: { filling?: boolean; slicesFailed?: boolean; error?: string | null }
): BriefSectionState {
  if (id === "arOverdue") return inferArOverdueState(data);
  if (id === "growth") return inferGrowthState(data);
  if (id === "exceptions") return inferExceptionsState(data, extras);
  if (id === "health") return inferHealthState(data, extras);
  if (id === "forecasts") return inferForecastsState(data, extras);
  return inferCollectionsState(data, extras);
}

export function briefSectionReady(
  data: any,
  id: BriefSectionId,
  extras?: { filling?: boolean; slicesFailed?: boolean; error?: string | null }
) {
  return briefSectionState(data, id, extras) === "ready";
}

export function markPartialBriefSections(
  payload: Record<string, unknown> | null,
  mode: "core" | "slices" | "full",
  arOverdueReady?: boolean
): Record<string, unknown> | null {
  if (!payload) return payload;
  const sections: BriefSections = Object.assign({}, CORE_PENDING, (payload.sections as BriefSections) || {});
  if (arOverdueReady || payload.arOverdueReady === true) {
    sections.arOverdue = "ready";
    sections.collections = "ready";
  } else if (payload.arOverdueReady === false || payload.arOverdueError) {
    sections.arOverdue = payload.arOverdueError ? "error" : "pending";
    sections.collections = sections.arOverdue;
  }
  if (mode === "slices" || mode === "full") {
    sections.exceptions = "ready";
    sections.health = "ready";
    sections.growth = hasOwn(payload, "lytd") && finiteNumberOrNull(payload.lytd) != null ? "ready" : "pending";
    sections.forecasts = "ready";
  }
  if (mode === "full") {
    sections.growth = hasOwn(payload, "lytd") && finiteNumberOrNull(payload.lytd) != null ? "ready" : sections.growth;
  }
  payload.sections = sections;
  payload.exceptionsReady = sections.exceptions === "ready";
  payload.growthReady = sections.growth === "ready";
  payload.healthReady = sections.health === "ready";
  payload.forecastsReady = sections.forecasts === "ready";
  if (sections.arOverdue === "ready") payload.arOverdueReady = true;
  return payload;
}

/**
 * Cached / chrome-first payloads used to store exceptions=[] and arOverdue=0.
 * Those are not real empties — rewrite them as pending so the UI skeletons.
 */
export function sanitizePartialBrief(payload: any): any {
  if (!payload || typeof payload !== "object") return payload;
  const next = payload;
  const partial = next.partial;
  const arReady = next.arOverdueReady === true && finiteNumberOrNull(next.arOverdue) != null;
  if (partial === "core" || partial === "slices") {
    markPartialBriefSections(next, partial === "slices" ? "slices" : "core", arReady);
  } else if (partial === "full") {
    markPartialBriefSections(next, "full", arReady);
  } else if (!partial) {
    markPartialBriefSections(next, "core", arReady);
  }

  if (!briefSectionReady(next, "arOverdue")) {
    if (next.arOverdue === 0 && next.arOverdueReady !== true) {
      next.arOverdue = null;
      next.arOverduePct = null;
    }
  }
  if (!briefSectionReady(next, "growth")) {
    if (next.ytdVsLytdPct === 1 || next.ytdVsLytdPct === 100) {
      next.ytdVsLytdPct = null;
    }
  }
  if (!briefSectionReady(next, "exceptions")) {
    next.exceptionsReady = false;
  }
  if (!briefSectionReady(next, "health")) {
    if (next.health && /^(healthy)$/i.test(String(next.health))) next.health = "";
    if (next.mikeBrief && next.mikeBrief.health && /^(healthy)$/i.test(String(next.mikeBrief.health))) {
      next.mikeBrief = Object.assign({}, next.mikeBrief, { health: "", headline: "", drivers: [], actions: [], text: "" });
    }
  }
  return next;
}

export function isBriefCacheable(data: any) {
  if (!data || data.error) return false;
  if (data.partial !== "full") return false;
  return briefSectionState(data, "exceptions") === "ready" && briefSectionState(data, "growth") === "ready";
}

export function emptyExceptionsIsPending(data: any, extras?: { filling?: boolean; slicesFailed?: boolean }) {
  const state = briefSectionState(data, "exceptions", extras);
  if (state !== "ready") return true;
  return false;
}

export function mergeBriefSections(prev: any, next: any): BriefSections {
  const a = briefSectionsOf(prev);
  const b = briefSectionsOf(next);
  const out: BriefSections = Object.assign({}, CORE_PENDING, a);
  for (let i = 0; i < BRIEF_SECTION_IDS.length; i++) {
    const id = BRIEF_SECTION_IDS[i];
    const incoming = b[id];
    if (incoming === "ready" || incoming === "error" || incoming === "unavailable") out[id] = incoming;
    else if (!out[id]) out[id] = incoming || "pending";
  }
  return out;
}

export function pickCoreMoneyFields(core: any) {
  const keys = [
    "ytd",
    "mtd",
    "yesterday",
    "thisWeek",
    "lastWeek",
    "lastWeekToDate",
    "thisWeekVsLastWeekPct",
    "ytdGp",
    "ar",
    "ap",
    "inventoryValue",
    "workingCapital",
    "windows",
    "hrefs",
    "syncGapYesterday",
    "syncGapMonth",
    "question",
  ];
  const out: Record<string, unknown> = {};
  if (!core) return out;
  for (let i = 0; i < keys.length; i++) {
    if (core[keys[i]] !== undefined) out[keys[i]] = core[keys[i]];
  }
  if (core.arOverdueReady === true && finiteNumberOrNull(core.arOverdue) != null) {
    out.arOverdue = core.arOverdue;
    out.arOverduePct = core.arOverduePct;
    out.arOverdueReady = true;
    out.arOverdueError = null;
  }
  return out;
}
