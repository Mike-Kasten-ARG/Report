import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "../../../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../../../lib/collections/letterAuth";
import { markLetterSendBounced } from "../../../../../lib/collections/letterSendLedger";
import { internalErrorResponse } from "../../../../../lib/http/internalError";

export const dynamic = "force-dynamic";

/**
 * POST /api/collections/letters/sends/bounce
 * Mock-only bounce status. Rejects live provider payloads.
 */
export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const rec = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    const sendId = String(rec.sendId || rec.id || "").trim();
    const provider = String(rec.provider || "mock").trim().toLowerCase();
    if (!sendId) {
      return NextResponse.json({ ok: false, error: "sendId is required" }, { status: 400 });
    }
    if (provider !== "mock" && provider !== "none") {
      return NextResponse.json(
        { ok: false, error: "Live bounce webhooks are not enabled. Mock provider only." },
        { status: 403 }
      );
    }
    const event = await markLetterSendBounced({
      tenantId: scoped.tenant.tenantId,
      sendId: sendId,
      provider: provider,
      error: rec.error != null ? String(rec.error) : "Mock bounce",
    });
    if (!event) {
      return NextResponse.json({ ok: false, error: "Send not found or not mockable" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, event: event }, { headers: { "Cache-Control": "no-store" } });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Bounce update failed";
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ ok: false, error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ ok: false, error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letters/sends/bounce');
  }
}
