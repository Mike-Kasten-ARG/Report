import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../../lib/auth/sessionTenant";
import { TEMPLATE_CSV } from "../../../../lib/glBudget/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const scoped = await requireApiSessionTenant();
  if (!scoped.ok) return scoped.response;
  return new NextResponse(TEMPLATE_CSV, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="gl-budget-template.csv"',
      "Cache-Control": "no-store",
    },
  });
}
