/**
 * Route helper for Collections client errors and setup 503s.
 * 400s are typed errors or exact allowlisted strings — never a regex on
 * driver/SQL text. 503 bodies are curated TODO copy only.
 */

import { NextResponse } from "next/server";
import { logMaskedSetupError, stripAppendedDriverText } from "../auth/setupHttpCopy";
import { collectionsSetupHttpStatus } from "./dbAccess";
import { isCollectionsClientError } from "./clientError";
import { internalErrorResponse } from "../http/internalError";

export { CollectionsClientError, collectionsClientError, isCollectionsClientError } from "./clientError";

export const COLLECTIONS_GENERIC_SETUP =
  "TODO(backend): Collections database setup is incomplete. Ask the database owner to GRANT the app role and CREATE missing tables — do not CREATE from the app.";

/** Exact store/parse throws. Do not match substrings of driver text. */
export const COLLECTIONS_CLIENT_400 = new Set([
  "Select a tenant",
  "customerId is required",
  "Customer is required",
  "Customer # is required.",
  "taskId is required",
  "customerId or invoiceId is required",
  "Note text is required",
  "Note text is too long",
  "amount must be a number 0 or greater",
  "followUpAt is required as an ISO date (YYYY-MM-DD)",
  "promisedAt is required as an ISO date (YYYY-MM-DD)",
  "promisedAt and followUpAt are required as ISO dates (YYYY-MM-DD)",
  "payment must be a number greater than 0",
  "Cannot record a partial payment on a cancelled promise",
  "promiseId must match a promise-to-pay on this customer",
  "Partial payments need the paid_amount column. Run app/lib/collections/owner-setup.sql as the database owner.",
  "reason is required",
  "reason is too long",
  "notes is too long",
  "exceptionType is required (invoice_dispute, short_pay, unapplied_cash, missing_pod, pricing, tax, account_hold)",
  "Company sender name is required (e.g. Y&B or the legal name).",
  "Logo must be an https image URL or a PNG/JPEG data URL.",
  "Blast pack mixed customers; send aborted for isolation.",
  "LIVE_COLLECTIONS_BULK_SEND_ENABLED is on — refuse this build.",
  "Mock send refused — recipient is not a valid email.",
  "Bounce updates accept only the mock provider. Live webhooks are not wired.",
]);

export const COLLECTIONS_CLIENT_404 = new Set(["Promise not found", "Exception not found"]);

export function collectionsPublicSetupCopy(message: string): string {
  const msg = String(message || "");
  if (msg.indexOf("TODO(backend)") === 0) return stripAppendedDriverText(msg);
  return COLLECTIONS_GENERIC_SETUP;
}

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

export function collectionsHttpResponse(
  err: unknown,
  logLabel: string,
  opts?: {
    okFalse?: boolean;
    extra?: Record<string, unknown>;
    setupCopy?: (copy: string) => string;
  }
): NextResponse {
  if (isCollectionsClientError(err)) {
    return NextResponse.json(jsonBody(err.message, opts), { status: err.status });
  }
  const message =
    err && typeof err === "object" && "message" in err ? String((err as { message?: unknown }).message || "") : "";
  if (COLLECTIONS_CLIENT_404.has(message)) {
    return NextResponse.json(jsonBody(message, opts), { status: 404 });
  }
  if (COLLECTIONS_CLIENT_400.has(message)) {
    return NextResponse.json(jsonBody(message, opts), { status: 400 });
  }
  if (message && collectionsSetupHttpStatus(message) === 503) {
    logMaskedSetupError(logLabel, err);
    let copy = collectionsPublicSetupCopy(message);
    if (opts && opts.setupCopy) copy = opts.setupCopy(copy);
    return NextResponse.json(jsonBody(copy, opts), { status: 503 });
  }
  return internalErrorResponse(err, logLabel);
}
