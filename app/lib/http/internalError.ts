/**
 * Repo-wide unexpected-500 helper. Log the real error server-side; never put
 * SQL, stacks, or .message in the HTTP body. Pass TenantAuthError and Pick-one
 * through unchanged. Do not import this from client components.
 */

import { NextResponse } from "next/server";
import { TenantAuthError } from "../auth/tenantAuthError";
import {
  isPickOneTenantError,
  PICK_ONE_TENANT,
  PICK_ONE_TENANT_STATUS,
  pickOneTenantResponseBody,
} from "../tenantScopeConstants";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "./publicErrorMessage";

export { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE };

function pickOneResponse(status?: number): NextResponse {
  return NextResponse.json(pickOneTenantResponseBody(), {
    status: status || PICK_ONE_TENANT_STATUS,
  });
}

export function internalErrorResponse(err: unknown, logLabel = "api"): NextResponse {
  if (err instanceof TenantAuthError) {
    if (err.message === PICK_ONE_TENANT || isPickOneTenantError(err.message)) {
      return pickOneResponse(err.status);
    }
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (isPickOneTenantError(err)) {
    return pickOneResponse();
  }
  console.error("[" + logLabel + "]", err);
  return NextResponse.json(
    { error: INTERNAL_ERROR_MESSAGE, code: INTERNAL_ERROR_CODE },
    { status: 500 }
  );
}
