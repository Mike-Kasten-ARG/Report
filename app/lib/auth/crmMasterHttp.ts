/**
 * Curated CRM-master 4xx/503 copy. Unknown throws, including SQL, become 500.
 */

import { NextResponse } from "next/server";
import { internalErrorResponse } from "../http/internalError";
import { CRM_ROLES_SETUP_ERROR } from "./crmRolesStore";
import { CRM_SALESMAN_WRITE_ERROR } from "./crmSalesmanAdmin";
import { curatedSetupCopy, logMaskedSetupError } from "./setupHttpCopy";

const CLIENT_400 = new Set([
  "userId is required",
  "tenantId is required",
  "userId and tenantId are required",
  "userId, tenantId, and slsman are required",
  "role must be salesperson, manager, or master",
  "Manager sees the full tenant, but no salesperson codes were found for this company.",
  "Salesperson needs at least one salesperson code from this company's books. Do not invent codes.",
]);

const CLIENT_404 = new Set(["User not found", "Tenant not found"]);

export const CRM_ROLES_SETUP_PUBLIC =
  "CRM roles setup is incomplete. Ask the database owner to grant the app role.";
export const CRM_SALESMAN_SETUP_PUBLIC =
  "CRM salesman setup is incomplete. Ask the database owner to grant the app role.";

const SETUP_PREFIXES = [CRM_ROLES_SETUP_ERROR, CRM_SALESMAN_WRITE_ERROR];

function publicSetupBody(setupPrefix: string): string {
  if (setupPrefix === CRM_ROLES_SETUP_ERROR) return CRM_ROLES_SETUP_PUBLIC;
  if (setupPrefix === CRM_SALESMAN_WRITE_ERROR) return CRM_SALESMAN_SETUP_PUBLIC;
  return CRM_ROLES_SETUP_PUBLIC;
}

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message || "");
  }
  return "";
}

export function crmMasterClientErrorResponse(err: unknown, logLabel: string): NextResponse {
  const msg = errorMessage(err);
  const setup = curatedSetupCopy(msg, SETUP_PREFIXES);
  if (setup) {
    logMaskedSetupError(logLabel, err);
    return NextResponse.json({ error: publicSetupBody(setup) }, { status: 503 });
  }
  if (msg === "User is not on this tenant") {
    return NextResponse.json({ error: msg }, { status: 403 });
  }
  if (CLIENT_404.has(msg)) return NextResponse.json({ error: msg }, { status: 404 });
  if (CLIENT_400.has(msg)) return NextResponse.json({ error: msg }, { status: 400 });
  return internalErrorResponse(err, logLabel);
}
