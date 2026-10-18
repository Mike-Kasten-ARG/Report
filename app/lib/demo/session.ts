import { NextResponse } from "next/server";
import { auth } from "../../../auth";
import { applyDemoOverlay, demoEnabledFromUser } from "./overlay";

export { demoEnabledFromUser } from "./overlay";

export async function sessionDemoEnabled(): Promise<boolean> {
  const session = await auth();
  return demoEnabledFromUser(session && session.user);
}

export async function demoPayload<T>(data: T): Promise<T> {
  if (data == null) return data;
  const session = await auth();
  if (!demoEnabledFromUser(session && session.user)) return data;
  const tag = session && session.user ? String(session.user.tenantCompanyTag || "") : "";
  try {
    const { loadVendorCandidates, loadCustomerCandidates } = await import("./resolveIdentityFilter");
    await Promise.all([loadVendorCandidates(tag || null), loadCustomerCandidates(tag || null)]);
  } catch {
    // Candidate warm is best-effort; standalone unique codes still invert.
  }
  return applyDemoOverlay(data, undefined, undefined, tag || null);
}

export async function demoJson(data: unknown, init?: ResponseInit): Promise<NextResponse> {
  return NextResponse.json(await demoPayload(data), init);
}
