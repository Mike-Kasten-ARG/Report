// @ts-nocheck
import { NextResponse } from "next/server";
import { buildCashFlowStatement } from "../../../lib/glCashFlow";
import { attachCashFlowLineDrills } from "../../../lib/glCashFlowDrill";
import { statementCalendarAsOf } from "../../../lib/glStatement/periodAdapter";
import { applyCashFlowLayout } from "../../../lib/glStatementLayout";
import { loadActiveStatementLayout, loadStatementLayout } from "../../../lib/glStatement/store";
import { resolveCombinedStatementLayout } from "../../../lib/glStatementLayoutCombined";
import { loadCoaAlignment } from "../../../lib/glCoaAlign";
import { requireGlRead, withGlAlign } from "../../../lib/glScope";
import { resolveStatementPeriodForScope } from "../../../lib/glTenantScope";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const resolved = await resolveStatementPeriodForScope(request, scoped.load);
    const calendar = statementCalendarAsOf(resolved.period, resolved.query);
    const year = calendar.year || (resolved.catalog[0] && resolved.catalog[0].calendarYear);
    // O/I/F map: CODER1_CASH_FLOW_ACTIVITY_MAP is the default. Pass { groupMap } to override.
    const statement = year ? buildCashFlowStatement(resolved.periods, year, calendar.month) : null;
    if (!statement) {
      return NextResponse.json({ error: "No GL periods available for a cash flow statement." }, { status: 404 });
    }
    let layoutName = "Ask Mike Cash Flow";
    let savedLayout = false;
    let layoutSource: "default" | "union" | "saved" = "default";
    let next = statement;
    try {
      const merged =
        scoped.load.mode === "combined" && scoped.load.tenantIds.length > 1
          ? await resolveCombinedStatementLayout({ tenantIds: scoped.load.tenantIds, kind: "cf" })
          : null;
      if (merged) {
        if (merged.layout) next = applyCashFlowLayout(statement, merged.layout);
        layoutName = merged.layoutName;
        savedLayout = merged.saved;
        layoutSource = merged.source;
      } else {
        const tenantId = scoped.load.primaryId;
        const layoutId = String(new URL(request.url).searchParams.get("layout") || "").trim();
        const saved = layoutId
          ? await loadStatementLayout(tenantId, layoutId)
          : await loadActiveStatementLayout(tenantId, "cf");
        if (saved && saved.kind === "cf") {
          next = applyCashFlowLayout(statement, saved.definition);
          layoutName = saved.name;
          savedLayout = true;
          layoutSource = "saved";
        }
      }
    } catch {
      next = statement;
    }
    next = attachCashFlowLineDrills(next, resolved.periods);
    const aligned = await loadCoaAlignment(
      scoped.scope,
      calendar.year || (resolved.catalog[0] && resolved.catalog[0].calendarYear) || null
    );
    return NextResponse.json(
      withGlAlign(
        Object.assign({}, next, {
          layoutName: layoutName,
          savedLayout: savedLayout,
          layoutSource: layoutSource,
          alignmentBanner: resolved.alignmentBanner,
        }),
        aligned.aligned
      )
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
