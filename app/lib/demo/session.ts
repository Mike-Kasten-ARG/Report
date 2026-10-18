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
  return applyDemoOverlay(data, undefined, undefined, tag || null);
}

export async function demoJson(data: unknown, init?: ResponseInit): Promise<NextResponse> {
  return NextResponse.json(await demoPayload(data), init);
}
