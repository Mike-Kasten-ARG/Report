/**
 * Curated CRM-master 4xx copy. Unknown throws, including SQL, become 500.
 */

import { NextResponse } from "next/server";
import { internalErrorResponse } from "../http/internalError";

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

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message || "");
  }
  return "";
}

export function crmMasterClientErrorResponse(err: unknown, logLabel: string): NextResponse {
  const msg = errorMessage(err);
  if (msg === "User is not on this tenant") {
    return NextResponse.json({ error: msg }, { status: 403 });
  }
  if (CLIENT_404.has(msg)) return NextResponse.json({ error: msg }, { status: 404 });
  if (CLIENT_400.has(msg)) return NextResponse.json({ error: msg }, { status: 400 });
  return internalErrorResponse(err, logLabel);
}
