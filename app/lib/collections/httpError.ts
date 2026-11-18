/**
 * Route helper for Collections client errors and setup 503s.
 */

import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "./dbAccess";
import { isCollectionsClientError } from "./clientError";
import { internalErrorResponse } from "../http/internalError";

export { CollectionsClientError, collectionsClientError, isCollectionsClientError } from "./clientError";

export function collectionsHttpResponse(
  err: unknown,
  logLabel: string,
  opts?: { okFalse?: boolean }
): NextResponse {
  if (isCollectionsClientError(err)) {
    const body = opts && opts.okFalse ? { ok: false, error: err.message } : { error: err.message };
    return NextResponse.json(body, { status: err.status });
  }
  const message =
    err && typeof err === "object" && "message" in err ? String((err as { message?: unknown }).message || "") : "";
  if (message && collectionsSetupHttpStatus(message) === 503) {
    const body = opts && opts.okFalse ? { ok: false, error: message } : { error: message };
    return NextResponse.json(body, { status: 503 });
  }
  return internalErrorResponse(err, logLabel);
}
