import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export async function GET() {
  return NextResponse.json({ version: "v5-diagnostic", timestamp: new Date().toISOString() });
}
