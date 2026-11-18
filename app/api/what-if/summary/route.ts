import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { parseYearMonth } from "../../../lib/db";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { describeWhatIf, encodeWhatIf, whatIfWindowLabel } from "../../../lib/whatIf/scenario";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const scales = await loadWhatIfScales(request);
    if (!scales) {
      return NextResponse.json(
        { error: "Add a what-if, such as gross profit 5 points higher." },
        { status: 400 }
      );
    }
    const parsed = parseYearMonth(request);
    const windowLabel = whatIfWindowLabel(parsed.year, parsed.month);
    const told = describeWhatIf({
      scenario: scales.scenario,
      windowLabel: windowLabel,
      window: scales.window,
      ytd: scales.ytd,
    });
    return NextResponse.json({
      code: encodeWhatIf(scales.scenario),
      kind: scales.scenario.kind,
      amount: scales.scenario.amount,
      hold: scales.scenario.hold,
      label: told.label,
      assumption: told.assumption,
      sentence: told.sentence,
      windowLabel: windowLabel,
      window: scales.window,
      ytd: scales.ytd,
      lytd: scales.lytd,
      mtd: scales.mtd,
    });
  } catch (e: any) {
    return internalErrorResponse(e, "what-if/summary");
  }
}
