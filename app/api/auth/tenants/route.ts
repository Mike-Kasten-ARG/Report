import { NextResponse } from "next/server";
import { auth } from "../../../../auth";
import { pickableTenantsForUser } from "../../../lib/auth/users";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  const user = session && session.user;
  if (!user || !user.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const tenants = await pickableTenantsForUser({
      userId: user.userId,
      isMaster: !!user.isMaster,
    });
    return NextResponse.json({
      tenants: tenants.map(function (t) {
        return {
          id: t.id,
          name: t.name,
          companyTag: t.company_tag,
        };
      }),
      isMaster: !!user.isMaster,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list tenants" }, { status: 500 });
  }
}
