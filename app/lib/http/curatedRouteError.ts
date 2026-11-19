/**
 * Route catch helper: typed ClientError or exact allowlisted strings become
 * 4xx. Setup throws become 503 with curated public copy. Everything else is
 * a generic 500. Never regex raw driver/SQL text for status.
 */

import { NextResponse } from "next/server";
import { logMaskedSetupError, PUBLIC_SETUP_MESSAGE } from "../auth/setupHttpCopy";
import { isClientError } from "./clientError";
import { internalErrorResponse } from "./internalError";

export { ClientError, clientError, isClientError } from "./clientError";
export { PUBLIC_SETUP_MESSAGE };

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message || "");
  }
  return "";
}

function withExtra(error: string, extra?: Record<string, unknown>): Record<string, unknown> {
  const body: Record<string, unknown> = { error: error };
  if (!extra) return body;
  const keys = Object.keys(extra);
  for (let i = 0; i < keys.length; i++) body[keys[i]] = extra[keys[i]];
  return body;
}

export function isTodoSetupMessage(msg: string): boolean {
  return String(msg || "").indexOf("TODO(backend)") === 0;
}

export function isTodoOrPermissionSetup(_err: unknown, msg: string): boolean {
  const text = String(msg || "");
  return text.indexOf("TODO(backend)") === 0 || text.toLowerCase().indexOf("permission denied") >= 0;
}

export function publicDbSetupMessage(err: unknown, logLabel: string, copy = PUBLIC_SETUP_MESSAGE): string {
  logMaskedSetupError(logLabel, err);
  return copy;
}

export function curatedRouteErrorResponse(
  err: unknown,
  logLabel: string,
  opts?: {
    client400?: ReadonlySet<string>;
    client404?: ReadonlySet<string>;
    extra?: Record<string, unknown>;
    setupCopy?: string;
    isSetup?: (err: unknown, msg: string) => boolean;
    setupExtra?: Record<string, unknown>;
  }
): NextResponse {
  if (isClientError(err)) {
    return NextResponse.json(withExtra(err.message, opts && opts.extra), { status: err.status });
  }
  const msg = errorMessage(err);
  if (opts && opts.client404 && opts.client404.has(msg)) {
    return NextResponse.json(withExtra(msg, opts.extra), { status: 404 });
  }
  if (opts && opts.client400 && opts.client400.has(msg)) {
    return NextResponse.json(withExtra(msg, opts.extra), { status: 400 });
  }
  const setup = opts && opts.isSetup ? opts.isSetup(err, msg) : !!(opts && opts.setupCopy && isTodoSetupMessage(msg));
  if (setup) {
    logMaskedSetupError(logLabel, err);
    return NextResponse.json(withExtra((opts && opts.setupCopy) || PUBLIC_SETUP_MESSAGE, (opts && opts.setupExtra) || (opts && opts.extra)), {
      status: 503,
    });
  }
  return internalErrorResponse(err, logLabel);
}
