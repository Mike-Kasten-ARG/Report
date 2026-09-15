import { NextResponse } from 'next/server';
import { requireApiTenant } from "../../lib/auth/sessionTenant";
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) return scoped.response;
  return NextResponse.json({ version: "v5-diagnostic", timestamp: new Date().toISOString() });
}
