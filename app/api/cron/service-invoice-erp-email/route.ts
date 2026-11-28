import { NextResponse } from "next/server";
import { cronAuthorized } from "../../../lib/mcubedArRun/cronAuth";
import { emailPendingErpInvoicesNightly } from "../../../lib/service/invoiceEmail";
import { EMAIL_NOT_CONFIGURED } from "../../../lib/service/serviceMail";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

/**
 * Cron-ready nightly batch. Documented vercel.json entry (do not apply here):
 * { "path": "/api/cron/service-invoice-erp-email", "schedule": "15 6 * * *" }
 * Cron `15 6 * * *` is 06:15 UTC (1:15 AM ET), not 15:06.
 */
async function handle(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await emailPendingErpInvoicesNightly();
    if (!result.configured) {
      return NextResponse.json({ ok: true, configured: false, error: EMAIL_NOT_CONFIGURED, night: result.night, tenants: [] });
    }
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ ok: false, error: "Nightly invoice email failed" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
