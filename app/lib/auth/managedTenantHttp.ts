/**
 * Curated tenant-admin 4xx/503 copy. Unknown throws, including SQL, become 500.
 */

import { NextResponse } from "next/server";
import { internalErrorResponse } from "../http/internalError";
import { PRODUCT_ACCESS_SETUP_ERROR } from "./productAccessStore";
import { curatedSetupCopy, logMaskedSetupError, PUBLIC_SETUP_MESSAGE } from "./setupHttpCopy";
import {
  TENANT_ALREADY_DELETED,
  TENANT_CONFIRM_MISMATCH,
  TENANT_CONFIRM_REQUIRED,
  TENANT_DELETE_LAST_ACTIVE,
  TENANTS_DELETED_AT_SETUP_ERROR,
} from "./tenantDelete";
import {
  TENANT_IDENTITY_REQUIRED,
  TENANT_SLUG_SPACES,
  TENANT_SLUG_TAKEN,
  TENANT_TAG_HAS_DATA,
  TENANT_TAG_TAKEN,
  TENANTS_WRITE_SETUP_PUBLIC,
  TENANTS_WRITE_SETUP_TODO,
} from "./tenantMaster";

const CLIENT_400 = new Set([
  "Company tag is required and must match this company's id (for example mg).",
  "Company tag must be 1–32 letters, numbers, underscore, or hyphen (no spaces).",
  "Name is required",
  "Name must be 80 characters or fewer",
  "Slug must be 1–32 letters, numbers, underscore, or hyphen.",
  TENANT_SLUG_SPACES,
  "tenantId is required",
  "A tenant with that company tag or slug already exists",
  "Cannot deactivate the last active tenant",
  TENANT_CONFIRM_MISMATCH,
  TENANT_CONFIRM_REQUIRED,
  TENANT_DELETE_LAST_ACTIVE,
  "Failed to create tenant",
  "name, active, or products is required",
  "name, slug, companyTag, active, or products is required",
  "products is required",
  TENANT_IDENTITY_REQUIRED,
  TENANT_SLUG_TAKEN,
  TENANT_TAG_TAKEN,
  TENANT_TAG_HAS_DATA,
]);

const CLIENT_404 = new Set(["Tenant not found", TENANT_ALREADY_DELETED]);

export const PRODUCT_ACCESS_SETUP_PUBLIC =
  "Product access setup is incomplete. Ask the database owner to finish setup.";
export const TENANTS_DELETED_AT_SETUP_PUBLIC =
  "Tenant delete setup is incomplete. Ask the database owner to finish setup.";

const SETUP_PREFIXES = [TENANTS_WRITE_SETUP_TODO, PRODUCT_ACCESS_SETUP_ERROR, TENANTS_DELETED_AT_SETUP_ERROR];

function publicSetupBody(setupPrefix: string): string {
  if (setupPrefix === PRODUCT_ACCESS_SETUP_ERROR) return PRODUCT_ACCESS_SETUP_PUBLIC;
  if (setupPrefix === TENANTS_DELETED_AT_SETUP_ERROR) return TENANTS_DELETED_AT_SETUP_PUBLIC;
  if (setupPrefix === TENANTS_WRITE_SETUP_TODO) return TENANTS_WRITE_SETUP_PUBLIC;
  return PUBLIC_SETUP_MESSAGE;
}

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
    logMaskedSetupError(logLabel, err);
    return NextResponse.json({ error: publicSetupBody(setup) }, { status: 503 });
  }
  if (CLIENT_404.has(msg)) return NextResponse.json({ error: msg }, { status: 404 });
  if (CLIENT_400.has(msg)) return NextResponse.json({ error: msg }, { status: 400 });
  return internalErrorResponse(err, logLabel);
}
