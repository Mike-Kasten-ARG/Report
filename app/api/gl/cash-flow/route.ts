// @ts-nocheck
import { NextResponse } from "next/server";
import { buildCashFlowStatement } from "../../../lib/glCashFlow";
import { loadGlPeriods, parseGlQuery } from "../../../lib/glLib";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const q = parseGlQuery(request);
    const loaded = await loadGlPeriods(q.year, 3);
    const year = q.year || loaded.pair.latest;
    const statement = buildCashFlowStatement(loaded.periods, year, q.month);
    if (!statement) {
      return NextResponse.json({ error: "No GL periods available for a cash flow statement." }, { status: 404 });
    }
    return NextResponse.json(statement);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
