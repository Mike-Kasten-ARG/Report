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
  const enabled = await sessionDemoEnabled();
  return enabled ? applyDemoOverlay(data) : data;
}

export async function demoJson(data: unknown, init?: ResponseInit): Promise<NextResponse> {
  return NextResponse.json(await demoPayload(data), init);
}
