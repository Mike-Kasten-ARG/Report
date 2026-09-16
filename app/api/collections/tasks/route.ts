import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { loadCollectionTasks } from "../../../lib/collections/loadTasks";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) return scoped.response;
  const { searchParams } = new URL(request.url);
  const data = await loadCollectionTasks({
    companyTag: String(scoped.companyTag || ""),
    filters: {
      q: searchParams.get("q") || "",
      agingBucket: searchParams.get("aging") || "",
      priority: searchParams.get("priority") || "",
      status: searchParams.get("status") || "",
    },
  });
  return NextResponse.json(data);
}
