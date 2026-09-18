/**
 * Mobile quick-log (CRM #5). Coder 5 mounts CrmMobileQuickLog in the Today shell.
 * Writes POST /api/crm/activities — alias of existing /api/crm/activity.
 * call | email | note only. No Collections. No commissions.
 */

import {
  CRM_ACTIVITY_API,
  parseCrmActivityNoteType,
  requireCrmActivityBody,
  requireCrmActivityEntityId,
  requireCrmActivityWriteEntityType,
  type CrmActivityWriteEntityType,
} from "./activityModel";

export const CRM_QUICK_LOG_HREF = "/crm/log";
export const CRM_ACTIVITIES_API = "/api/crm/activities";
export const CRM_QUICK_LOG_SLOT = "mobile-quick-log";

export const CRM_QUICK_LOG_TYPES = ["call", "email", "note"] as const;
export type CrmQuickLogType = (typeof CRM_QUICK_LOG_TYPES)[number];

export type CrmQuickLogTarget = {
  entityType: CrmActivityWriteEntityType;
  entityId: string;
  entityName: string;
  nteCustomerId: string;
};

export type CrmQuickLogPayload = CrmQuickLogTarget & {
  noteType: CrmQuickLogType;
  body: string;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function parseCrmQuickLogType(value: unknown): CrmQuickLogType {
  const parsed = parseCrmActivityNoteType(value);
  if (parsed === "call" || parsed === "email") return parsed;
  return "note";
}

export function crmQuickLogTypeLabel(value: unknown): string {
  const type = parseCrmQuickLogType(value);
  if (type === "call") return "Call";
  if (type === "email") return "Email";
  return "Note";
}

export function crmQuickLogSubmitLabel(value: unknown): string {
  const type = parseCrmQuickLogType(value);
  if (type === "call") return "Log call";
  if (type === "email") return "Log email";
  return "Log note";
}

export function crmQuickLogHref(opts?: {
  entityType?: string | null;
  entityId?: string | null;
  entityName?: string | null;
  nteCustomerId?: string | null;
  noteType?: string | null;
}): string {
  const params = new URLSearchParams();
  try {
    if (opts && opts.entityType) params.set("entityType", requireCrmActivityWriteEntityType(opts.entityType));
  } catch {
    /* skip invalid entityType */
  }
  const entityId = text(opts && opts.entityId);
  const entityName = text(opts && opts.entityName);
  const nteCustomerId = text(opts && opts.nteCustomerId);
  if (entityId) params.set("entityId", entityId);
  if (entityName) params.set("entityName", entityName);
  if (nteCustomerId) params.set("nteCustomerId", nteCustomerId);
  if (opts && opts.noteType) params.set("noteType", parseCrmQuickLogType(opts.noteType));
  const qs = params.toString();
  return qs ? CRM_QUICK_LOG_HREF + "?" + qs : CRM_QUICK_LOG_HREF;
}

export function buildCrmQuickLogPayload(input: {
  entityType: unknown;
  entityId: unknown;
  entityName?: unknown;
  nteCustomerId?: unknown;
  noteType?: unknown;
  body: unknown;
}): CrmQuickLogPayload {
  const entityType = requireCrmActivityWriteEntityType(input.entityType);
  const entityId = requireCrmActivityEntityId(input.entityId);
  const body = requireCrmActivityBody(input.body);
  const noteType = parseCrmQuickLogType(input.noteType);
  const nteCustomerId = text(input.nteCustomerId) || (entityType === "account" ? entityId : "");
  return {
    entityType: entityType,
    entityId: entityId,
    entityName: text(input.entityName),
    nteCustomerId: nteCustomerId,
    noteType: noteType,
    body: body,
  };
}

/** Existing notes API — activities is the mobile/Today alias. */
export function crmActivityWriteApi(): string {
  return CRM_ACTIVITIES_API || CRM_ACTIVITY_API;
}
