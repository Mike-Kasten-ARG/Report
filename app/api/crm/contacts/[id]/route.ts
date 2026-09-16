import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../../lib/auth/sessionTenant";
import { loadCrmContact } from "../../../../lib/crm/contacts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  try {
    const gated = await requireMasterSession();
    if (!gated.ok) return gated.response;
    const id = String((params && params.id) || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Contact id is required" }, { status: 400 });
    }
    const data = await loadCrmContact(decodeURIComponent(id));
    if (!data) {
      return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load CRM contact";
    const missing =
      /CRM_DATABASE_URL is not set|was not found on CRM_DATABASE_URL/i.test(msg);
    return NextResponse.json({ error: msg }, { status: missing ? 503 : 500 });
  }
}
