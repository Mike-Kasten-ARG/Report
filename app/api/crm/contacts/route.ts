import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import { loadCrmContacts } from "../../../lib/crm/contacts";
import { parseContactFilters } from "../../../lib/crm/contactsSource";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireMasterSession();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const data = await loadCrmContacts(parseContactFilters(searchParams));
    return NextResponse.json(data);
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load CRM contacts";
    const missing =
      /CRM_DATABASE_URL is not set|was not found on CRM_DATABASE_URL/i.test(msg);
    return NextResponse.json({ error: msg }, { status: missing ? 503 : 500 });
  }
}
