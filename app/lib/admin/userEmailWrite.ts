import { NextResponse } from "next/server";
import { getAuthSession } from "../auth/sessionTenant";
import {
  SELF_EMAIL_RECIPIENT_ERROR,
  USER_EMAIL_IN_USE,
  isUserEmailError,
} from "../auth/userEmail";
import {
  PUBLIC_SETUP_MESSAGE,
  curatedRouteErrorResponse,
  isTodoOrPermissionSetup,
} from "../http/curatedRouteError";

export function bodyHasEmail(body: Record<string, unknown> | null | undefined) {
  return !!(body && Object.prototype.hasOwnProperty.call(body, "email"));
}

/** Session is Master. Ask Mike Admin email writes stay Master-only. */
export async function adminActorIsMaster() {
  const session = await getAuthSession();
  return !!(session && session.user && session.user.isMaster);
}

/** Exact user-write validation copy. Unknown/SQL throws are not classified by regex. */
export const ADMIN_USER_CLIENT_400 = new Set([
  "Invalid email",
  "Invalid request",
  "Forbidden",
  USER_EMAIL_IN_USE,
  SELF_EMAIL_RECIPIENT_ERROR,
  "Username is required",
  "Password is required",
  "Username already exists",
  "At least one tenant is required",
  "Invalid permission role",
  "The seeded master user cannot be deactivated",
  "Cannot deactivate the last master user",
  "Master users cannot be changed here",
  "Cannot remove the last master user",
  "The seeded master user cannot lose master",
  "User has no tenant membership",
  "User is not a member of that tenant",
  "tenantId is required when the user has multiple memberships",
  "allowedTabs must be an array",
]);

export const ADMIN_USER_CLIENT_404 = new Set(["User not found", "Tenant not found or inactive"]);

export function adminUserWriteErrorResponse(e: unknown, _fallback: string) {
  if (isUserEmailError(e)) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
  return curatedRouteErrorResponse(e, "admin/users", {
    client400: ADMIN_USER_CLIENT_400,
    client404: ADMIN_USER_CLIENT_404,
    setupCopy: PUBLIC_SETUP_MESSAGE,
    isSetup: isTodoOrPermissionSetup,
  });
}
