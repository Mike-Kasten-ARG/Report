/**
 * Curated tenant-admin 4xx/503 copy. Unknown throws, including SQL, become 500.
 */

import { NextResponse } from "next/server";
import { internalErrorResponse } from "../http/internalError";
import { PRODUCT_ACCESS_SETUP_ERROR } from "./productAccessStore";
import { curatedSetupCopy } from "./setupHttpCopy";
import {
  TENANT_ALREADY_DELETED,
  TENANT_CONFIRM_MISMATCH,
  TENANT_CONFIRM_REQUIRED,
  TENANT_DELETE_LAST_ACTIVE,
  TENANTS_DELETED_AT_SETUP_ERROR,
} from "./tenantDelete";
import { tenantsWriteSetupError } from "./tenantMaster";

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
  "name, active, or products is required",
  "products is required",
]);

const CLIENT_404 = new Set(["Tenant not found", TENANT_ALREADY_DELETED]);

const SETUP_PREFIXES = [tenantsWriteSetupError(), PRODUCT_ACCESS_SETUP_ERROR, TENANTS_DELETED_AT_SETUP_ERROR];

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message || "");
  }
  return "";
}

export function managedTenantErrorResponse(err: unknown, logLabel: string): NextResponse {
  const msg = errorMessage(err);
  const setup = curatedSetupCopy(msg, SETUP_PREFIXES);
  if (setup) {
    console.error("[" + logLabel + "]", err);
    return NextResponse.json({ error: setup }, { status: 503 });
  }
  if (CLIENT_404.has(msg)) return NextResponse.json({ error: msg }, { status: 404 });
  if (CLIENT_400.has(msg)) return NextResponse.json({ error: msg }, { status: 400 });
  return internalErrorResponse(err, logLabel);
}
