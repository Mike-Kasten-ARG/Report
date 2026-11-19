// @ts-nocheck
import { NextResponse } from "next/server";
import { buildCashFlowStatement } from "../../../lib/glCashFlow";
import { attachCashFlowLineDrills } from "../../../lib/glCashFlowDrill";
import { fanOutCashFlowStatements, presentCombinedCashFlow } from "../../../lib/glCashFlowCombined";
import { parseStatementPeriodQuery, statementCalendarAsOf } from "../../../lib/glStatement/periodAdapter";
import { applyCashFlowLayout } from "../../../lib/glStatementLayout";
import { loadActiveStatementLayout, loadStatementLayout } from "../../../lib/glStatement/store";
import { resolveCombinedStatementLayout } from "../../../lib/glStatementLayoutCombined";
import { loadCoaAlignment } from "../../../lib/glCoaAlign";
import { requireGlRead, withGlAlign } from "../../../lib/glScope";
import { GL_COMBINED_ALIGNMENT_BANNER, resolveStatementPeriodForScope } from "../../../lib/glTenantScope";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateGlCashFlow } from "../../../lib/whatIf/restate";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const combined = scoped.load.mode === "combined" && scoped.load.tenantIds.length > 1;
    const query = parseStatementPeriodQuery(request);
    const requestedMonth =
      (query.fiscalPeriod != null && query.fiscalPeriod >= 1 && query.fiscalPeriod <= 12) ||
      !!(query.calendarKey || query.periodKey);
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

    if (combined) {
      const fan = await fanOutCashFlowStatements({
        load: scoped.load,
        queryFiscalYear: query.fiscalYear,
        layout: layout,
        loadSlice: async function (slice) {
          const one = await resolveStatementPeriodForScope(request, slice);
          const calendar = statementCalendarAsOf(one.period, one.query);
          return {
            periods: one.periods,
            year: calendar.year || (one.catalog[0] && one.catalog[0].calendarYear) || null,
            month: requestedMonth ? calendar.month : null,
            fiscalYear: one.period ? one.period.fiscalYear : query.fiscalYear,
          };
        },
        finish: function (statement, periods) {
          return attachCashFlowLineDrills(statement, periods);
        },
      });
      if (!fan.parts.length) {
        return NextResponse.json(
          {
            error: fan.partialBanner || "Cash flow could not be loaded for any tenant.",
            partialBanner: fan.partialBanner,
            missingTenants: fan.missingTenants,
            failedTenants: fan.failedTenants,
          },
          { status: 500 }
        );
      }
      const scales = await loadWhatIfScales(request);
      const payload = presentCombinedCashFlow(fan.parts, {
        layoutName: layoutName,
        savedLayout: savedLayout,
        layoutSource: layoutSource,
        alignmentBanner: GL_COMBINED_ALIGNMENT_BANNER,
        partialBanner: fan.partialBanner,
        monthAlignBanner: fan.monthAlignBanner,
        missingTenants: fan.missingTenants,
        failedTenants: fan.failedTenants,
      });
      return NextResponse.json(scales ? restateGlCashFlow(payload, scales.scenario) : payload);
    }

    const resolved = await resolveStatementPeriodForScope(request, scoped.load);
    const calendar = statementCalendarAsOf(resolved.period, resolved.query);
    const year = calendar.year || (resolved.catalog[0] && resolved.catalog[0].calendarYear);
    const statement = year ? buildCashFlowStatement(resolved.periods, year, requestedMonth ? calendar.month : null) : null;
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
    const scales = await loadWhatIfScales(request);
    const payload = withGlAlign(
      Object.assign({}, next, {
        layoutName: layoutName,
        savedLayout: savedLayout,
        layoutSource: layoutSource,
        alignmentBanner: resolved.alignmentBanner,
      }),
      aligned.aligned
    );
    return NextResponse.json(scales ? restateGlCashFlow(payload, scales.scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "gl/cash-flow");
  }
}
