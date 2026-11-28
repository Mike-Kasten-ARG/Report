import { withServiceWrite, readJson } from "../_d";
import { createEstimate, listEstimates } from "../../../lib/service/estimatesStore";
import { loadSettings } from "../../../lib/service/estimatesStore";
import { ownJobScope } from "../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withServiceWrite(request, "service/estimates", async function (ctx) {
    const scope = await ownJobScope(ctx);
    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get("jobId");
    const estimates = await listEstimates(ctx.tenantId, jobId, scope.techId);
    return { estimates: estimates };
  });
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/estimates", async function (ctx) {
    const scope = await ownJobScope(ctx);
    const body = await readJson(request);
    const estimate = await createEstimate(
      ctx.tenantId,
      {
        jobId: String(body.jobId || ""),
        name: body.name == null ? undefined : String(body.name),
        createdBy: ctx.username,
      },
      scope.techId
    );
    const settings = await loadSettings(ctx.tenantId);
    return { estimate: estimate, settings: settings };
  });
}
