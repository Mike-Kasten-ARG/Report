import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import { ContactsSourceError, loadCrmContacts } from "../../../lib/crm/contacts";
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
      /CRM_DATABASE_URL is not set|public\.nte_contacts was not found on CRM_DATABASE_URL/i.test(msg);
    const contactTables = e instanceof ContactsSourceError ? e.contactTables : [];
    return NextResponse.json(
      { error: msg, source: { env: "CRM_DATABASE_URL", contactTables: contactTables } },
      { status: missing ? 503 : 500 }
    );
  }
}
