/**
 * Route helper for CRM client errors and setup 503s.
 * 400s are exact allowlisted strings. 503 bodies are curated admin setup copy only.
 */

import { NextResponse } from "next/server";
import { logMaskedSetupError } from "../auth/setupHttpCopy";
import { isClientError } from "../http/clientError";
import { INTERNAL_ERROR_MESSAGE, internalErrorResponse } from "../http/internalError";
import { CRM_FOLLOW_UP_CLIENT_400, CRM_FOLLOW_UP_CLIENT_404 } from "./activitiesMvpModel";
import {
  crmPublicSetupCopy,
  crmRouteStatus,
  isCrmSetupMessage,
} from "./schemaErrors";

export { CRM_GENERIC_SETUP, crmPublicSetupCopy } from "./schemaErrors";
export { CRM_FOLLOW_UP_CLIENT_400, CRM_FOLLOW_UP_CLIENT_404 };

export const CRM_CONTACTS_CLIENT_400 = new Set([
  "Contact id is required",
  "tenant is required",
  "No hygiene fields to update (contactType, isPrimaryEmail, dontSendMassMail)",
  "No contact fields to update (email, phone, title, contactType, isPrimaryEmail, dontSendMassMail)",
]);

export const CRM_CONTACTS_CLIENT_404 = new Set(["Contact not found"]);

export const CRM_CONTACTS_CLIENT_409 = new Set(["Contact id matched multiple rows"]);

export const CRM_ACTIVITY_CLIENT_400 = new Set([
  "Select a tenant",
  "entityType must be account or contact",
  "entityType must be account, contact, or opportunity",
  "entityId is required",
  "entityId is invalid",
  "Note text is required",
  "Note text is too long",
  "scope is required",
  "Account does not match contact",
]);

export const CRM_ACTIVITY_CLIENT_404 = new Set(["Account not found", "Contact not found"]);

export const CRM_CAPTURE_CLIENT_400 = new Set(["provider must be microsoft or google"]);

/** Always-on 400s for routes that call crmHttpResponse without a client400 set. */
export const CRM_HTTP_CLIENT_400 = new Set(["scope is required"]);

function jsonBody(
  error: string,
  opts?: { okFalse?: boolean; extra?: Record<string, unknown> }
): Record<string, unknown> {
  const body: Record<string, unknown> = opts && opts.okFalse ? { ok: false, error: error } : { error: error };
  if (opts && opts.extra) {
    const keys = Object.keys(opts.extra);
    for (let i = 0; i < keys.length; i++) body[keys[i]] = opts.extra[keys[i]];
  }
  return body;
}

function origMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "message" in err) {
    const raw = String((err as { message?: unknown }).message || "").trim();
    if (raw) return raw;
  }
  return fallback;
}

export function crmHttpResponse(
  err: unknown,
  logLabel: string,
  opts?: {
    fallback?: string;
    extra?: Record<string, unknown>;
    okFalse?: boolean;
    client400?: ReadonlySet<string>;
    client404?: ReadonlySet<string>;
    client409?: ReadonlySet<string>;
  }
): NextResponse {
  if (isClientError(err) && err.status >= 400 && err.status < 500) {
    const allowed =
      err.status === 400
        ? (opts && opts.client400) || CRM_HTTP_CLIENT_400
        : err.status === 404
          ? opts && opts.client404
          : err.status === 409
            ? opts && opts.client409
            : undefined;
    if (err.status === 400 && CRM_HTTP_CLIENT_400.has(err.message)) {
      return NextResponse.json(jsonBody(err.message, opts), { status: 400 });
    }
    if (allowed && allowed.has(err.message)) {
      return NextResponse.json(jsonBody(err.message, opts), { status: err.status });
    }
  }
  const fallback = (opts && opts.fallback) || "Failed";
  const orig = origMessage(err, fallback);
  if (opts && opts.client409 && opts.client409.has(orig)) {
    return NextResponse.json(jsonBody(orig, opts), { status: 409 });
  }
  if (opts && opts.client404 && opts.client404.has(orig)) {
    return NextResponse.json(jsonBody(orig, opts), { status: 404 });
  }
  if (opts && opts.client400 && opts.client400.has(orig)) {
    return NextResponse.json(jsonBody(orig, opts), { status: 400 });
  }
  if (isCrmSetupMessage(orig) || crmRouteStatus(orig) === 503) {
    logMaskedSetupError(logLabel, err);
    return NextResponse.json(jsonBody(crmPublicSetupCopy(orig), opts), { status: 503 });
  }
  return internalErrorResponse(err, logLabel);
}

export function crmActivityHttpResponse(
  err: unknown,
  logLabel: string,
  opts?: { fallback?: string; extra?: Record<string, unknown> }
): NextResponse {
  return crmHttpResponse(err, logLabel, {
    fallback: opts && opts.fallback,
    extra: opts && opts.extra,
    client400: CRM_ACTIVITY_CLIENT_400,
    client404: CRM_ACTIVITY_CLIENT_404,
  });
}

export function crmFollowUpHttpResponse(
  err: unknown,
  logLabel: string,
  opts?: { fallback?: string; extra?: Record<string, unknown> }
): NextResponse {
  return crmHttpResponse(err, logLabel, {
    fallback: opts && opts.fallback,
    extra: opts && opts.extra,
    client400: CRM_FOLLOW_UP_CLIENT_400,
    client404: CRM_FOLLOW_UP_CLIENT_404,
  });
}

export function crmContactsHttpResponse(
  err: unknown,
  logLabel: string,
  opts?: { fallback?: string; extra?: Record<string, unknown> }
): NextResponse {
  return crmHttpResponse(err, logLabel, {
    fallback: opts && opts.fallback,
    extra: opts && opts.extra,
    client400: CRM_CONTACTS_CLIENT_400,
    client404: CRM_CONTACTS_CLIENT_404,
    client409: CRM_CONTACTS_CLIENT_409,
  });
}

export function crmFollowUpActionError(
  err: unknown,
  fallback: string,
  statusFor: (msg: string) => number
): { error: string; status: number } {
  const orig = origMessage(err, fallback);
  const status = statusFor(orig);
  if (status === 503) {
    logMaskedSetupError("crm/follow-up", err);
    return { error: crmPublicSetupCopy(orig), status: 503 };
  }
  if (status < 500) return { error: orig, status: status };
  console.error("[crm/follow-up]", err);
  return { error: INTERNAL_ERROR_MESSAGE, status: 500 };
}

export { INTERNAL_ERROR_MESSAGE };
