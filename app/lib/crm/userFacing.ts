/**
 * Customer-facing CRM copy. Show human labels only — never UUIDs,
 * nteCustomerId, table names, schema columns, or CRM_DATABASE_URL.
 * IDs stay on hrefs / API params; they do not belong in UI text.
 */

import { apiUiErrorText } from "../http/publicErrorMessage";
import { PICK_ONE_COMPANY, PICK_ONE_TENANT } from "../tenantScopeConstants";
import { isCrmSetupMessage } from "./schemaErrors";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const INTERNAL_FIELD_NAME_RE =
  /^(nteCustomerId|nte_customer_id|informCustomerId|inform_customer_id|entityId|entity_id|tenantId|opportunityId|contactId|accountId)$/i;

const INTERNAL_COPY_RE =
  /CRM_DATABASE_URL|TODO\(backend\)|public\.(crm_|nte_)|\bcrm_[a-z0-9_]+\b|\bnte_[a-z0-9_]+\b|nteCustomerId|inform_customer_id|informCustomerId|expected_close_date|created_at|owner_name|all_status|cust_num|information_schema|schema\.sql|GRANT SELECT|permission denied|does not exist/i;

export function isCrmOpaqueId(value: unknown): boolean {
  const text = String(value == null ? "" : value).trim();
  if (!text) return true;
  return UUID_RE.test(text) || INTERNAL_FIELD_NAME_RE.test(text);
}

export function crmLooksInternal(text: unknown): boolean {
  return INTERNAL_COPY_RE.test(String(text == null ? "" : text));
}

export function crmDisplayLabel(preferred: unknown, fallback?: unknown, empty = "—"): string {
  const first = String(preferred == null ? "" : preferred).trim();
  if (first && !isCrmOpaqueId(first)) return first;
  const second = String(fallback == null ? "" : fallback).trim();
  if (second && !isCrmOpaqueId(second)) return second;
  return empty;
}

export function crmUserFacingError(error: unknown, fallback = "Something went wrong. Try again."): string {
  const msg =
    error && typeof error === "object" && "message" in error && (error as Error).message
      ? String((error as Error).message)
      : String(error == null ? "" : error);
  const text = msg.trim();
  if (!text) return fallback;
  if (text === PICK_ONE_COMPANY || text.indexOf(PICK_ONE_TENANT) >= 0) return PICK_ONE_COMPANY;
  if (!isCrmSetupMessage(text) && !crmLooksInternal(text) && !/\b\w+Id is required\b/i.test(text)) {
    return text;
  }
  if (/CRM_DATABASE_URL is not set|must use CRM_DATABASE_URL|not DATABASE_URL/i.test(text)) {
    return "Ask Mike CRM is not connected yet. Nothing was invented.";
  }
  if (/permission denied|GRANT /i.test(text)) {
    return "You don’t have permission to view this right now.";
  }
  if (/was not found|does not exist|is missing /i.test(text)) {
    return "This list isn’t available yet. Try again later.";
  }
  return fallback;
}

/** CRM editors: keep 4xx/503 copy (already sanitized), generic otherwise. */
export function crmApiUiErrorText(error: unknown, status?: number): string {
  const code = Number(status);
  if (code === 503 || (code >= 400 && code < 500)) {
    return crmUserFacingError(error);
  }
  return apiUiErrorText(error, status);
}
