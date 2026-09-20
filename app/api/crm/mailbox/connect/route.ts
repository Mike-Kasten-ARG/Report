import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { mailboxAuthorizeUrl, mailboxOauthReady } from "../../../../lib/crm/mailboxOauth";
import { parseMailboxProvider } from "../../../../lib/crm/mailboxModel";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const gated = await requireCrmActivityApi();
  if (!gated.ok) return gated.response;
  const provider = parseMailboxProvider(new URL(request.url).searchParams.get("provider"));
  if (!provider) return NextResponse.json({ error: "provider must be google or microsoft" }, { status: 400 });
  if (!mailboxOauthReady(provider)) {
    return NextResponse.json(
      {
        error:
          provider === "microsoft"
            ? "Set MICROSOFT_CRM_CLIENT_ID and MICROSOFT_CRM_CLIENT_SECRET, then reconnect Outlook."
            : "Set GOOGLE_CRM_CLIENT_ID and GOOGLE_CRM_CLIENT_SECRET, then reconnect Google.",
      },
      { status: 503 }
    );
  }
  const state = Buffer.from(
    JSON.stringify({ t: gated.tenantId, u: gated.userId, p: provider }),
    "utf8"
  ).toString("base64url");
  return NextResponse.redirect(mailboxAuthorizeUrl({ request: request, provider: provider, state: state }));
}
