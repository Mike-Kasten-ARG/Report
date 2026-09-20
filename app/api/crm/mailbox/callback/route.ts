import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { parseMailboxProvider } from "../../../../lib/crm/mailboxModel";
import { exchangeMailboxCode } from "../../../../lib/crm/mailboxOauth";
import { saveMailboxConnection } from "../../../../lib/crm/mailboxStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const gated = await requireCrmActivityApi();
  if (!gated.ok) return gated.response;
  const url = new URL(request.url);
  const err = String(url.searchParams.get("error") || "").trim();
  if (err) {
    return NextResponse.redirect(new URL("/crm/mailbox?error=" + encodeURIComponent(err), request.url));
  }
  const code = String(url.searchParams.get("code") || "").trim();
  const stateRaw = String(url.searchParams.get("state") || "").trim();
  if (!code || !stateRaw) {
    return NextResponse.redirect(new URL("/crm/mailbox?error=missing-code", request.url));
  }
  let provider = parseMailboxProvider(url.searchParams.get("provider"));
  try {
    const state = JSON.parse(Buffer.from(stateRaw, "base64url").toString("utf8")) as { p?: string };
    provider = parseMailboxProvider(state.p) || provider;
  } catch {
    /* keep query provider */
  }
  if (!provider) {
    return NextResponse.redirect(new URL("/crm/mailbox?error=bad-provider", request.url));
  }
  try {
    const tokens = await exchangeMailboxCode({ request: request, provider: provider, code: code });
    await saveMailboxConnection({
      tenantId: gated.tenantId,
      userId: gated.userId,
      provider: provider,
      email: tokens.email,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
    });
    return NextResponse.redirect(new URL("/crm/mailbox?connected=" + provider, request.url));
  } catch (e: any) {
    return NextResponse.redirect(
      new URL("/crm/mailbox?error=" + encodeURIComponent(e.message || "connect-failed"), request.url)
    );
  }
}
