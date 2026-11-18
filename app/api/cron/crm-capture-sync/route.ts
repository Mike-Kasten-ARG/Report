import { NextResponse } from "next/server";
import {
  ingestCapturedItems,
  listConnectedMailboxesForSync,
  liveAccessToken,
  markMailboxSync,
  resolveCaptureSyncScope,
} from "../../../lib/crm/capture";
import { CRM_SYNC_PUBLIC_ERROR } from "../../../lib/crm/captureModel";
import { fetchCaptureItems } from "../../../lib/crm/captureProviders";
import { logMaskedSetupError } from "../../../lib/auth/setupHttpCopy";
import { internalErrorResponse } from "../../../lib/http/internalError";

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
    let denied = 0;
    let errors = 0;
    const denies: { tenantId: string; userId: string; provider: string; reason: string }[] = [];
    for (let i = 0; i < rows.length; i++) {
      const connection = rows[i];
      try {
        const resolved = await resolveCaptureSyncScope({
          tenantId: connection.tenantId,
          userId: connection.userId,
        });
        if (!resolved.ok) {
          denied += 1;
          denies.push({
            tenantId: connection.tenantId,
            userId: connection.userId,
            provider: connection.provider,
            reason: resolved.reason,
          });
          console.warn(
            "[crm-capture-sync] skip mailbox reason=" +
              resolved.reason +
              " tenant=" +
              connection.tenantId +
              " user=" +
              connection.userId +
              " provider=" +
              connection.provider
          );
          continue;
        }
        const accessToken = await liveAccessToken(connection);
        const items = await fetchCaptureItems({
          provider: connection.provider,
          accessToken: accessToken,
          mailboxEmail: connection.mailboxEmail,
        });
        const result = await ingestCapturedItems({
          tenantId: resolved.tenantId,
          companyTag: resolved.companyTag,
          createdBy: connection.mailboxEmail,
          items: items,
          scope: resolved.scope,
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
        logMaskedSetupError("cron/crm-capture-sync", e);
        await markMailboxSync({
          tenantId: connection.tenantId,
          userId: connection.userId,
          provider: connection.provider,
          error: CRM_SYNC_PUBLIC_ERROR,
        });
      }
    }
    return NextResponse.json({
      ok: true,
      mailboxes: rows.length,
      inserted: inserted,
      linked: linked,
      skipped: skipped,
      denied: denied,
      denies: denies,
      errors: errors,
    });
  } catch (e: any) {
    return internalErrorResponse(e, "cron/crm-capture-sync");
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
