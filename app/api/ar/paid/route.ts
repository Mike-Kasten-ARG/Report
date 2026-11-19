import { NextResponse } from "next/server";
import {
  AR_PAID_TENANT_CONCURRENCY,
  AR_PAID_TIMEOUT_MESSAGE,
  applyArPaidServerTiming,
  arPaidHttpError,
  loadPaidSliceCached,
  mapWithConcurrency,
  type ArPaidRetryInfo,
} from "../../../lib/arPaidLoad";
import { loadPaidSlice } from "../../../lib/arPaidSlice";
import { mergeArPaidSlices, presentArPaid, type ArPaidSlice } from "../../../lib/arPaidMerge";
import { parseArQuery } from "../../../lib/arQuery";
import {
  querySalesmanScope,
  requireApiTenantScope,
  sliceScopeToSingleTenant,
  type TenantScope,
} from "../../../lib/tenant-scope";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoArQuery } from "../../../lib/demo/resolveIdentityFilter";
import { restateArPaid } from "../../../lib/whatIf/ar";
import { scenarioFromRequest } from "../../../lib/whatIf/scenario";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const startedAt = Date.now();
  let retriedTenants = 0;
  function onRetry() {
    retriedTenants += 1;
  }
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const scenario = scenarioFromRequest(request);
    const present = async function (data: any, combined: boolean) {
      const body = presentArPaid(data, combined);
      return demoJson(scenario ? restateArPaid(body, scenario) : body);
    };
    if (scope.mode === "combined" && scope.tenantTags.length > 1) {
      const parts = await mapWithConcurrency(scope.tenantTags, AR_PAID_TENANT_CONCURRENCY, function (tag) {
        return loadPaidSliceFor(sliceScopeToSingleTenant(scope, tag), request, onRetry);
      });
      return applyArPaidServerTiming(await present(mergeArPaidSlices(parts), true), startedAt, retriedTenants);
    }
    return applyArPaidServerTiming(
      await present(await loadPaidSliceFor(scope, request, onRetry), false),
      startedAt,
      retriedTenants
    );
  } catch (e: any) {
    const fail = arPaidHttpError(e);
    if (fail.status === 503) {
      const headers = new Headers();
      if (fail.retryAfter) headers.set("Retry-After", fail.retryAfter);
      return applyArPaidServerTiming(
        NextResponse.json({ error: AR_PAID_TIMEOUT_MESSAGE }, { status: 503, headers: headers }),
        startedAt,
        retriedTenants
      );
    }
    return applyArPaidServerTiming(internalErrorResponse(e, "ar/paid"), startedAt, retriedTenants);
  }
}

async function loadPaidSliceFor(
  scope: TenantScope,
  request: Request,
  onRetry?: (info: ArPaidRetryInfo) => void
): Promise<ArPaidSlice> {
  const salesmanScope = querySalesmanScope(scope);
  const q = await resolveDemoArQuery(
    Object.assign({}, parseArQuery(request, "paid", salesmanScope), { companyTag: scope.primary.tag })
  );
  return loadPaidSliceCached(scope, q, function () {
    return loadPaidSlice(scope, q);
  }, onRetry);
}
