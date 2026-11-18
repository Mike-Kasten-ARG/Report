/**
 * Curated tenant-admin 4xx copy. Unknown throws, including SQL, become 500.
 */

import { NextResponse } from "next/server";
import { internalErrorResponse } from "../http/internalError";
import {
  TENANT_ALREADY_DELETED,
  TENANT_CONFIRM_MISMATCH,
  TENANT_CONFIRM_REQUIRED,
  TENANT_DELETE_LAST_ACTIVE,
} from "./tenantDelete";

const CLIENT_400 = new Set([
  "Company tag is required and must match this company's id (for example mg).",
  "Company tag must be 1–32 letters, numbers, underscore, or hyphen (no spaces).",
  "Name is required",
  "Name must be 80 characters or fewer",
  "Slug must be 1–32 letters, numbers, underscore, or hyphen.",
  "tenantId is required",
  "A tenant with that company tag or slug already exists",
  "Cannot deactivate the last active tenant",
  TENANT_CONFIRM_MISMATCH,
  TENANT_CONFIRM_REQUIRED,
  TENANT_DELETE_LAST_ACTIVE,
  "Failed to create tenant",
]);

const CLIENT_404 = new Set(["Tenant not found", TENANT_ALREADY_DELETED]);

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message || "");
  }
  return "";
}

export function managedTenantErrorResponse(err: unknown, logLabel: string): NextResponse {
  const msg = errorMessage(err);
  if (CLIENT_404.has(msg)) return NextResponse.json({ error: msg }, { status: 404 });
  if (CLIENT_400.has(msg)) return NextResponse.json({ error: msg }, { status: 400 });
  return internalErrorResponse(err, logLabel);
}
