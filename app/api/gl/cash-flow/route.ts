// @ts-nocheck
import { NextResponse } from "next/server";
import { buildCashFlowStatement } from "../../../lib/glCashFlow";
import { attachCashFlowLineDrills } from "../../../lib/glCashFlowDrill";
import { fanOutCashFlowStatements, presentCombinedCashFlow } from "../../../lib/glCashFlowCombined";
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
    const month = calendar.month;
    const combined = scoped.load.mode === "combined" && scoped.load.tenantIds.length > 1;
    let layoutName = "Ask Mike Cash Flow";
    let savedLayout = false;
    let layoutSource: "default" | "union" | "saved" = "default";
    let layout = null;
    try {
      if (combined) {
        const merged = await resolveCombinedStatementLayout({ tenantIds: scoped.load.tenantIds, kind: "cf" });
        layout = merged.layout;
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
          layout = saved.definition;
          layoutName = saved.name;
          savedLayout = true;
          layoutSource = "saved";
        }
      }
    } catch {
      layout = null;
    }

    if (combined && year) {
      const parts = await fanOutCashFlowStatements({
        load: scoped.load,
        year: year,
        month: month,
        layout: layout,
        loadPeriods: async function (slice) {
          const one = await resolveStatementPeriodForScope(request, slice);
          return one.periods;
        },
        finish: function (statement, periods) {
          return attachCashFlowLineDrills(statement, periods);
        },
      });
      if (!parts.length) {
        return NextResponse.json({ error: "No GL periods available for a cash flow statement." }, { status: 404 });
      }
      return NextResponse.json(
        presentCombinedCashFlow(parts, {
          layoutName: layoutName,
          savedLayout: savedLayout,
          layoutSource: layoutSource,
          alignmentBanner: resolved.alignmentBanner,
        })
      );
    }

    const statement = year ? buildCashFlowStatement(resolved.periods, year, month) : null;
    if (!statement) {
      return NextResponse.json({ error: "No GL periods available for a cash flow statement." }, { status: 404 });
    }
    let next = statement;
    try {
      if (layout) next = applyCashFlowLayout(statement, layout);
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
