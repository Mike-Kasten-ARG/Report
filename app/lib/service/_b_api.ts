import { demoJson } from "../demo/session";
import { requireServiceTenant } from "./auth";
import { serviceHttpResponse } from "./db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function withServiceRead(
  request: Request,
  logLabel: string,
  fn: (auth: { tenantId: string; username: string; userId: string }) => Promise<unknown>
) {
  try {
    const scoped = await requireServiceTenant(request);
    if (!scoped.ok) return scoped.response;
    return demoJson(await fn(scoped));
  } catch (e: unknown) {
    return serviceHttpResponse(e, logLabel);
  }
}

export async function withServiceWrite(
  request: Request,
  logLabel: string,
  fn: (auth: { tenantId: string; username: string; userId: string; request: Request }) => Promise<unknown>
) {
  try {
    const scoped = await requireServiceTenant(request);
    if (!scoped.ok) return scoped.response;
    return demoJson(await fn({ ...scoped, request: request }));
  } catch (e: unknown) {
    return serviceHttpResponse(e, logLabel);
  }
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(function () {
    return {};
  });
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}
