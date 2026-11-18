import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { CRM_CAPTURE_HREF, requireCrmCaptureProvider } from "../../../../lib/crm/captureModel";
import { buildCaptureAuthorizeUrl, captureProviderConfigured, signCaptureState } from "../../../../lib/crm/captureOAuth";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function redirectTo(request: Request, pathname: string, search?: string) {
  const url = new URL(request.url);
  url.pathname = pathname;
  url.search = search || "";
  return NextResponse.redirect(url);
}

/** Start Outlook / Google mailbox + calendar OAuth. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const provider = requireCrmCaptureProvider(searchParams.get("provider"));
    if (!captureProviderConfigured(provider)) {
      return redirectTo(request, CRM_CAPTURE_HREF, "?error=not-configured");
    }
    const state = signCaptureState({
      tenantId: gated.tenantId,
      userId: gated.userId,
      provider: provider,
      nonce: randomBytes(8).toString("hex"),
      exp: Date.now() + 15 * 60 * 1000,
    });
    return NextResponse.redirect(buildCaptureAuthorizeUrl({ provider: provider, state: state }));
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to start mailbox connect");
    if (/provider must be/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (crmRouteStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    return internalErrorResponse(e, "crm/integrations/connect");
  }
}
