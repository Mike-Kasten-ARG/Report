import { runAskQuestion } from "../ask/run";
import type { SalesmanScope } from "../auth/salesmanFilter";
import type { SessionTenant } from "../auth/sessionTenant";
import { isPredictMode } from "../askSaved/normalize";
import { getSavedPrompt, listSavedPrompts } from "../askSaved/store";
import type { SavedPrompt } from "../askSaved/types";
import type { BriefSection } from "./types";
import {
  CUSTOM_BRIEF_PATH,
  customBriefSectionsToEmail,
  normalizeCustomBriefPromptIds,
  normalizeCustomBriefUserId,
  sectionFromAskError,
  sectionFromMissingPrompt,
  type CustomBriefPromptMeta,
  type CustomBriefSection,
} from "./customBriefShared";

export {
  CUSTOM_BRIEF_PATH,
  CUSTOM_BRIEF_PROMPT_MAX,
  CUSTOM_BRIEF_TIMEZONE,
  MORNING_BRIEF_PATH,
  addCustomBriefPromptId,
  customBriefAsOf,
  customBriefAvailableRows,
  customBriefDbSetupError,
  CUSTOM_BRIEF_SETUP_PUBLIC,
  customBriefEmptyReason,
  customBriefNeedsColumns,
  customBriefSectionsToEmail,
  customBriefSelectedRows,
  defaultCustomBriefConfig,
  isMissingColumn,
  moveCustomBriefPromptId,
  normalizeCustomBriefPromptIds,
  normalizeCustomBriefUserId,
  pickCustomBriefFromRow,
  removeCustomBriefPromptId,
  sectionFromAskError,
  sectionFromMissingPrompt,
  type CustomBriefConfig,
  type CustomBriefEmptyReason,
  type CustomBriefPickerRow,
  type CustomBriefPromptMeta,
  type CustomBriefSection,
} from "./customBriefShared";

export { customBriefColumnsReady, resetCustomBriefColumnsCache } from "./customBriefProbe";

export async function resolveCustomBriefPrompts(
  tenantId: string,
  ownerUserId: string | null,
  ids: string[]
): Promise<CustomBriefPromptMeta[]> {
  const wanted = normalizeCustomBriefPromptIds(ids);
  const out: CustomBriefPromptMeta[] = [];
  const owner = normalizeCustomBriefUserId(ownerUserId);
  for (let i = 0; i < wanted.length; i++) {
    const id = wanted[i];
    if (!owner) {
      out.push({ id: id, name: "Saved prompt", prompt: "", mode: "normal", missing: true });
      continue;
    }
    try {
      const saved = await getSavedPrompt(tenantId, owner, id);
      if (!saved) {
        out.push({ id: id, name: "Saved prompt", prompt: "", mode: "normal", missing: true });
        continue;
      }
      out.push({
        id: saved.id,
        name: saved.name,
        prompt: saved.prompt,
        mode: saved.mode,
        missing: false,
      });
    } catch {
      out.push({ id: id, name: "Saved prompt", prompt: "", mode: "normal", missing: true });
    }
  }
  return out;
}

export async function listCustomBriefPickerPrompts(tenantId: string, userId: string): Promise<SavedPrompt[]> {
  try {
    return await listSavedPrompts(tenantId, userId);
  } catch {
    return [];
  }
}

export type RunCustomBriefOpts = {
  request: Request;
  companyTag: string;
  tenantId: string;
  prompts: CustomBriefPromptMeta[];
  year?: unknown;
  month?: unknown;
  salesman?: unknown;
  branch?: unknown;
  productLine?: unknown;
  priceGroup?: unknown;
  allowedTabs?: string[] | null;
  isMaster?: boolean;
  salesmanScope?: SalesmanScope | null;
  ownerUserId?: string | null;
  sessionTenant?: SessionTenant | null;
};

export async function runCustomBriefSections(opts: RunCustomBriefOpts): Promise<CustomBriefSection[]> {
  const sections: CustomBriefSection[] = [];
  for (let i = 0; i < opts.prompts.length; i++) {
    const meta = opts.prompts[i];
    if (meta.missing || !meta.prompt) {
      sections.push(sectionFromMissingPrompt(meta));
      continue;
    }
    try {
      const asked = await runAskQuestion({
        request: opts.request,
        companyTag: opts.companyTag,
        question: meta.prompt,
        predict: isPredictMode(meta.mode),
        year: opts.year,
        month: opts.month,
        salesman: opts.salesman,
        branch: opts.branch,
        productLine: opts.productLine,
        priceGroup: opts.priceGroup,
        allowedTabs: opts.allowedTabs != null ? opts.allowedTabs : null,
        isMaster: !!opts.isMaster,
        tenantId: opts.tenantId,
        surface: "custom-brief",
        salesmanScope: opts.salesmanScope,
        sessionTenant: opts.sessionTenant,
        briefOwnerUserId: opts.ownerUserId,
      });
      if (!asked.ok) {
        sections.push(sectionFromAskError(meta, asked.error));
        continue;
      }
      sections.push({
        id: meta.id,
        name: meta.name,
        prompt: meta.prompt,
        mode: meta.mode,
        predict: isPredictMode(meta.mode),
        answer: asked.answer || "",
        sources: asked.sources || [],
        nextSteps: asked.nextSteps || [],
        error: null,
      });
    } catch (e: unknown) {
      const msg =
        e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Ask Mike failed";
      sections.push(sectionFromAskError(meta, msg));
    }
  }
  return sections;
}

export async function loadCustomBriefEmailSections(opts: {
  request: Request;
  companyTag: string;
  tenantId: string;
  enabled: boolean;
  ownerUserId: string | null;
  promptIds: string[];
  isMaster?: boolean;
  salesmanScope?: SalesmanScope | null;
}): Promise<BriefSection[]> {
  if (!opts.enabled) return [];
  const ids = normalizeCustomBriefPromptIds(opts.promptIds);
  if (!ids.length) return [];
  try {
    const prompts = await resolveCustomBriefPrompts(opts.tenantId, opts.ownerUserId, ids);
    const sections = await runCustomBriefSections({
      request: opts.request,
      companyTag: opts.companyTag,
      tenantId: opts.tenantId,
      prompts: prompts,
      allowedTabs: null,
      isMaster: opts.isMaster === true,
      salesmanScope: opts.salesmanScope,
      ownerUserId: opts.ownerUserId,
    });
    return customBriefSectionsToEmail(sections) as BriefSection[];
  } catch (e: unknown) {
    const msg = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "unknown error";
    return [
      {
        title: "Custom Brief",
        summary: "Could not load Custom Brief this morning: " + msg,
        href: CUSTOM_BRIEF_PATH,
        bullets: [],
      },
    ];
  }
}
