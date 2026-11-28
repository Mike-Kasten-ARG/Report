/**
 * Shared /api/service route wrapper (A). Auth, optional manage-role gate, demoJson, 503 setup.
 */

import { NextResponse } from "next/server";
import { demoJson } from "../demo/session";
import { requireServiceTenant, serviceRoleCanManage, type ServiceTenantOk } from "./auth";
import {
  FIELD_PERMISSIONS_NOT_PROVISIONED,
  isFieldPermissionsNotProvisioned,
  serviceJsonPayload,
} from "./costMarginAccess";
import { getServiceSql, serviceHttpResponse, type ServiceSql } from "./db";

export type ServiceManageKind = "settings" | "technicians";

export async function serviceApi(
  request: Request,
  logLabel: string,
  fn: (auth: ServiceTenantOk, sql: ServiceSql) => Promise<unknown>,
  opts?: { manage?: ServiceManageKind }
): Promise<NextResponse> {
  const auth = await requireServiceTenant(request);
  if (!auth.ok) return auth.response;
  if (opts && opts.manage && !serviceRoleCanManage(auth.serviceRole)) {
    const error =
      opts.manage === "technicians" ? "You cannot change technicians." : "You cannot change settings.";
    return NextResponse.json({ error: error }, { status: 403 });
  }
  try {
    const sql = getServiceSql();
    const body = await fn(auth, sql);
    if (body instanceof NextResponse) return body;
    return demoJson(await serviceJsonPayload(auth, body, sql));
  } catch (e) {
    if (isFieldPermissionsNotProvisioned(e)) {
      return NextResponse.json({ error: FIELD_PERMISSIONS_NOT_PROVISIONED }, { status: 503 });
    }
    return serviceHttpResponse(e, logLabel);
  }
}
