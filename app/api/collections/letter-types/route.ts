import { NextResponse } from "next/server";
import { listLetterTypes } from "../../../lib/collections/letterTypes";
import { requireCollectionsMaster } from "../../../lib/collections/letterAuth";

export const dynamic = "force-dynamic";

/** Coder 2: GET /api/collections/letter-types → [{ id, name, key }] */
export async function GET() {
  const gated = await requireCollectionsMaster();
  if (!gated.ok) return gated.response;
  return NextResponse.json(listLetterTypes(), {
    headers: { "Cache-Control": "no-store" },
  });
}
