import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { ingestCapturedItems } from "../../../../lib/crm/capture";
import { parseCaptureIngestBody } from "../../../../lib/crm/captureProviders";
import { demoJson } from "../../../../lib/demo/session";
import { crmHttpResponse } from "../../../../lib/crm/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Normalized email/meeting ingest (tests, webhooks, manual). Links to Account + Opp. */
export async function POST(request: Request) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const items = parseCaptureIngestBody(body);
    if (!items.length) {
      return NextResponse.json({ ok: false, error: "items are required" }, { status: 400 });
    }
    const result = await ingestCapturedItems({
      tenantId: gated.tenantId,
      createdBy: gated.username,
      items: items,
      scope: gated.scope,
    });
    return demoJson({ ok: true, ...result }, { status: 201 });
  } catch (e: unknown) {
    return crmHttpResponse(e, "crm/integrations/ingest", { fallback: "Failed to ingest captured activity" });
  }
}
