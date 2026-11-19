import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { saveMailboxConnection } from "../../../../lib/crm/capture";
import { CRM_CAPTURE_HREF } from "../../../../lib/crm/captureModel";
import { exchangeCaptureCode, readCaptureState } from "../../../../lib/crm/captureOAuth";
import { logMaskedSetupError } from "../../../../lib/auth/setupHttpCopy";
import { CRM_CAPTURE_CLIENT_400 } from "../../../../lib/crm/httpError";
import { crmErrorText, isCrmSetupMessage } from "../../../../lib/crm/schemaErrors";
import { INTERNAL_ERROR_MESSAGE } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function redirectTo(request: Request, pathname: string, search?: string) {
  const url = new URL(request.url);
  url.pathname = pathname;
  url.search = search || "";
  return NextResponse.redirect(url);
}

/** OAuth callback for mailbox + calendar. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const err = String(searchParams.get("error") || "").trim();
    if (err) return redirectTo(request, CRM_CAPTURE_HREF, "?error=" + encodeURIComponent(err));
    const state = readCaptureState(searchParams.get("state"));
    if (state.tenantId !== gated.tenantId || state.userId !== gated.userId) {
      return redirectTo(request, CRM_CAPTURE_HREF, "?error=state-mismatch");
    }
    const code = String(searchParams.get("code") || "").trim();
    if (!code) return redirectTo(request, CRM_CAPTURE_HREF, "?error=missing-code");
    const tokens = await exchangeCaptureCode({ provider: state.provider, code: code });
    await saveMailboxConnection({
      tenantId: gated.tenantId,
      userId: gated.userId,
      provider: state.provider,
      tokens: tokens,
    });
    return redirectTo(request, CRM_CAPTURE_HREF, "?connected=1&provider=" + encodeURIComponent(state.provider));
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Mailbox connect failed");
    let copy = INTERNAL_ERROR_MESSAGE;
    if (CRM_CAPTURE_CLIENT_400.has(msg)) copy = msg;
    else if (isCrmSetupMessage(msg)) {
      logMaskedSetupError("crm/integrations/callback", e);
      copy = msg;
    } else {
      console.error("[crm/integrations/callback]", e);
    }
    return redirectTo(request, CRM_CAPTURE_HREF, "?error=" + encodeURIComponent(copy.slice(0, 160)));
  }
}
