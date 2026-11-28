import { NextResponse } from "next/server";
import { demoJson } from "../../demo/session";
import { requireServiceTenant, serviceRoleCanManage, type ServiceTenantOk } from "../auth";
import { serviceJsonPayload } from "../costMarginAccess";
import { serviceClientError, serviceHttpResponse } from "../db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export { bodyField } from "./parse";

export type ServiceBAuth = ServiceTenantOk;
export type ServiceBManageOpts = { manage?: boolean };

export const SERVICE_B_MANAGE: ServiceBManageOpts = { manage: true };

function manageDenied() {
  return NextResponse.json({ error: "You cannot manage this." }, { status: 403 });
}

function rejectIfCannotManage(auth: ServiceTenantOk, opts?: ServiceBManageOpts) {
  if (opts && opts.manage && !serviceRoleCanManage(auth.serviceRole)) return manageDenied();
  return null;
}

export async function withServiceRead(
  request: Request,
  logLabel: string,
  fn: (auth: ServiceTenantOk) => Promise<unknown>,
  opts?: ServiceBManageOpts
) {
  try {
    const scoped = await requireServiceTenant(request);
    if (!scoped.ok) return scoped.response;
    const denied = rejectIfCannotManage(scoped, opts);
    if (denied) return denied;
    return demoJson(await serviceJsonPayload(scoped, await fn(scoped)));
  } catch (e: unknown) {
    return serviceHttpResponse(e, logLabel);
  }
}

export async function withServiceWrite(
  request: Request,
  logLabel: string,
  fn: (auth: ServiceTenantOk & { request: Request }) => Promise<unknown>,
  opts?: ServiceBManageOpts
) {
  try {
    const scoped = await requireServiceTenant(request);
    if (!scoped.ok) return scoped.response;
    const denied = rejectIfCannotManage(scoped, opts);
    if (denied) return denied;
    return demoJson(await serviceJsonPayload(scoped, await fn({ ...scoped, request: request })));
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

export function assertContentLength(request: Request, maxBytes: number) {
  const raw = request.headers.get("content-length");
  if (!raw) return;
  const n = Number(raw);
  if (Number.isFinite(n) && n > maxBytes) throw serviceClientError(400, "File is too large");
}

export async function readLimitedArrayBuffer(request: Request, maxBytes: number): Promise<Uint8Array> {
  assertContentLength(request, maxBytes);
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const step = await reader.read();
    if (step.done) break;
    const value = step.value;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) throw serviceClientError(400, "File is too large");
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }
  return out;
}
