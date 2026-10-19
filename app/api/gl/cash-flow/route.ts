// @ts-nocheck
import { NextResponse } from "next/server";
import { buildCashFlowStatement } from "../../../lib/glCashFlow";
import { attachCashFlowLineDrills } from "../../../lib/glCashFlowDrill";
import { fanOutCashFlowStatements, presentCombinedCashFlow, sliceGlLoadScope } from "../../../lib/glCashFlowCombined";
import {
  parseStatementPeriodQuery,
  statementCalendarAsOf,
} from "../../../lib/glStatement/periodAdapter";
import { parseCalendarKey } from "../../../lib/financial-reporting";
import { applyCashFlowLayout } from "../../../lib/glStatementLayout";
import { loadActiveStatementLayout, loadStatementLayout } from "../../../lib/glStatement/store";
import { resolveCombinedStatementLayout } from "../../../lib/glStatementLayoutCombined";
import { loadCoaAlignment } from "../../../lib/glCoaAlign";
import { requireGlRead, withGlAlign } from "../../../lib/glScope";
import { GL_COMBINED_ALIGNMENT_BANNER, resolveStatementPeriodForScope } from "../../../lib/glTenantScope";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function parseCashFlowYearMonth(request: Request) {
  const query = parseStatementPeriodQuery(request);
  const cal = parseCalendarKey(query.calendarKey);
  if (cal) return { year: cal.year, month: cal.month };
  return { year: query.fiscalYear, month: query.fiscalPeriod };
}

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const combined = scoped.load.mode === "combined" && scoped.load.tenantIds.length > 1;
    const light = parseCashFlowYearMonth(request);
    let year = light.year;
    let month = light.month;
    let alignmentBanner = combined ? GL_COMBINED_ALIGNMENT_BANNER : null;
    let resolved = null;
    // Combined CF fans out per tenant. Do not load the merged chart just to
    // read year/month — useGlQuery always sends year (M4).
    if (!combined || !year) {
      const periodLoad = combined ? sliceGlLoadScope(scoped.load, 0) : scoped.load;
      resolved = await resolveStatementPeriodForScope(request, periodLoad);
      const calendar = statementCalendarAsOf(resolved.period, resolved.query);
      year = year || calendar.year || (resolved.catalog[0] && resolved.catalog[0].calendarYear);
      if (month == null) month = calendar.month;
      if (!combined) alignmentBanner = resolved.alignmentBanner;
    }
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
      const fan = await fanOutCashFlowStatements({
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
      if (!fan.parts.length) {
        return NextResponse.json({ error: "No GL periods available for a cash flow statement." }, { status: 404 });
      }
      return NextResponse.json(
        presentCombinedCashFlow(fan.parts, {
          layoutName: layoutName,
          savedLayout: savedLayout,
          layoutSource: layoutSource,
          alignmentBanner: alignmentBanner,
          partialBanner: fan.partialBanner,
          monthAlignBanner: fan.monthAlignBanner,
          missingTenants: fan.missingTenants,
          failedTenants: fan.failedTenants,
        })
      );
    }

    if (!resolved) {
      resolved = await resolveStatementPeriodForScope(request, scoped.load);
      alignmentBanner = resolved.alignmentBanner;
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
    const aligned = await loadCoaAlignment(scoped.scope, year || null);
    return NextResponse.json(
      withGlAlign(
        Object.assign({}, next, {
          layoutName: layoutName,
          savedLayout: savedLayout,
          layoutSource: layoutSource,
          alignmentBanner: alignmentBanner,
        }),
        aligned.aligned
      )
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
