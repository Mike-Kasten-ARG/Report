import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../lib/mcubedAr/guard";
import { arErrorResponse, readJsonBody } from "../../../../lib/mcubedAr/http";
import { setBalance } from "../../../../lib/mcubedAr/ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const body = await readJsonBody(request);
    return NextResponse.json(
      await setBalance(
        { newBalanceCents: body.newBalanceCents, note: body.note },
        { userId: gated.userId, username: gated.username }
      )
    );
  } catch (err) {
    return arErrorResponse(err);
  }
}
