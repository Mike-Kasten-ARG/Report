import { NextResponse } from "next/server";
import { auth } from "../../../auth";
import { applyDemoOverlay, demoEnabledFromUser } from "./overlay";

export { demoEnabledFromUser } from "./overlay";

export async function sessionDemoEnabled(): Promise<boolean> {
  const session = await auth();
  return demoEnabledFromUser(session && session.user);
}

export async function sessionDemoCompanyTag(): Promise<string | null> {
  const session = await auth();
  const tag = session && session.user ? String(session.user.tenantCompanyTag || "").trim() : "";
  return tag || null;
}

export async function warmDemoIdentityCandidates(companyTag?: string | null) {
  try {
    const { loadVendorCandidates, loadCustomerCandidates } = await import("./resolveIdentityFilter");
    const tag = companyTag == null ? null : companyTag;
    await Promise.all([loadVendorCandidates(tag), loadCustomerCandidates(tag)]);
  } catch (err) {
    console.error("warmDemoIdentityCandidates failed; Demo identity filters fail-closed", err);
  }
}

export async function demoPayload<T>(data: T): Promise<T> {
  if (data == null) return data;
  const session = await auth();
  if (!demoEnabledFromUser(session && session.user)) return data;
  const tag = session && session.user ? String(session.user.tenantCompanyTag || "").trim() : "";
  await warmDemoIdentityCandidates(tag || null);
  return applyDemoOverlay(data, undefined, undefined, tag || null);
}

export async function demoJson(data: unknown, init?: ResponseInit): Promise<NextResponse> {
  return NextResponse.json(await demoPayload(data), init);
}
