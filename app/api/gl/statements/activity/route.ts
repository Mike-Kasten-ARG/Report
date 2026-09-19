import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { loadAccountActivity } from "../../../../lib/glStatementLoad";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const glNum = String(new URL(request.url).searchParams.get("item") || "").trim();
    if (!glNum) return NextResponse.json({ error: "item is required" }, { status: 400 });
    const data = await loadAccountActivity({
      request: request,
      companyTag: scoped.companyTag,
      glNum: glNum,
    });
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load activity" }, { status: 500 });
  }
}
