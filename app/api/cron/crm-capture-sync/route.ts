import { NextResponse } from "next/server";
import {
  ingestCapturedItems,
  listConnectedMailboxesForSync,
  liveAccessToken,
  markMailboxSync,
} from "../../../lib/crm/capture";
import { fetchCaptureItems } from "../../../lib/crm/captureProviders";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const runtime = "nodejs";

function cronAuthorized(request: Request) {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  return header === "Bearer " + secret;
}

async function handle(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const rows = await listConnectedMailboxesForSync();
    let inserted = 0;
    let linked = 0;
    let skipped = 0;
    let errors = 0;
    for (let i = 0; i < rows.length; i++) {
      const connection = rows[i];
      try {
        const accessToken = await liveAccessToken(connection);
        const items = await fetchCaptureItems({
          provider: connection.provider,
          accessToken: accessToken,
          mailboxEmail: connection.mailboxEmail,
        });
        const result = await ingestCapturedItems({
          tenantId: connection.tenantId,
          createdBy: connection.mailboxEmail,
          items: items,
        });
        inserted += result.inserted;
        linked += result.linked;
        skipped += result.skipped;
        await markMailboxSync({
          tenantId: connection.tenantId,
          userId: connection.userId,
          provider: connection.provider,
        });
      } catch (e: unknown) {
        errors += 1;
        const msg = e && typeof e === "object" && "message" in e ? String((e as { message?: string }).message) : "Sync failed";
        await markMailboxSync({
          tenantId: connection.tenantId,
          userId: connection.userId,
          provider: connection.provider,
          error: msg,
        });
      }
    }
    return NextResponse.json({
      ok: true,
      mailboxes: rows.length,
      inserted: inserted,
      linked: linked,
      skipped: skipped,
      errors: errors,
    });
  } catch (e: any) {
    return NextResponse.json(
      { ok: false, error: e && e.message ? e.message : "CRM capture cron failed" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
