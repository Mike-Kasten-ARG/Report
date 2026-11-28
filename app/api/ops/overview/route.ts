import { NextResponse } from "next/server";
import { loadOverview } from "../../../lib/opsLib";
import { loadOverviewCore } from "../../../lib/opsOverviewCore";
import { opsOverviewErrorJson, opsOverviewLoadMode, opsOverviewSlicesErrorJson } from "../../../lib/opsOverviewMode";
import { loadOverviewSlices } from "../../../lib/opsOverviewSlices";
import { parseOpsQuery } from "../../../lib/opsQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoOpsQuery } from "../../../lib/demo/resolveIdentityFilter";
import { restateOpsOverview } from "../../../lib/whatIf/operations";
import { scenarioFromRequest } from "../../../lib/whatIf/scenario";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoOpsQuery(
      Object.assign({}, parseOpsQuery(request, scoped.salesmanScope), { companyTag: companyTag })
    );
    const mode = opsOverviewLoadMode(new URL(request.url).searchParams);
    const scenario = scenarioFromRequest(request);
    if (mode === "core") {
      const payload = await loadOverviewCore(q);
      return demoJson(scenario ? restateOpsOverview(payload, scenario) : payload);
    }
    if (mode === "slices") {
      try {
        const payload = await loadOverviewSlices(q);
        return demoJson(scenario ? restateOpsOverview(payload, scenario) : payload);
      } catch (err: unknown) {
        console.error(err);
        return NextResponse.json(opsOverviewSlicesErrorJson(), { status: 500 });
      }
    }
    const payload = await loadOverview(q);
    return demoJson(scenario ? restateOpsOverview(payload, scenario) : payload);
  } catch (e: unknown) {
    console.error(e);
    return NextResponse.json(opsOverviewErrorJson(), { status: 500 });
  }
}
