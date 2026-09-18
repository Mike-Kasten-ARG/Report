import { NextResponse } from "next/server";
import { auth } from "../../../auth";
import { applyDemoOverlay, demoEnabledFromUser } from "./overlay";

export { demoEnabledFromUser } from "./overlay";

export async function sessionDemoEnabled(): Promise<boolean> {
  const session = await auth();
  return demoEnabledFromUser(session && session.user);
}

export async function demoJson(data: unknown, init?: ResponseInit): Promise<NextResponse> {
  const enabled = await sessionDemoEnabled();
  return NextResponse.json(enabled ? applyDemoOverlay(data) : data, init);
}
