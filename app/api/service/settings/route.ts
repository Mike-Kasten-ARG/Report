import { serviceApi } from "../../../lib/service/routeHandler";
import { loadServiceSettings, saveServiceSettings } from "../../../lib/service/settingsStore";
import type { ServiceSettingsInput } from "../../../lib/service/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return serviceApi(request, "service/settings", async function (auth, sql) {
    return loadServiceSettings(sql, auth.tenantId, auth.tenantName);
  });
}

export async function PUT(request: Request) {
  return serviceApi(
    request,
    "service/settings",
    async function (auth, sql) {
      const body = (await request.json().catch(function () {
        return {};
      })) as Record<string, unknown>;
      const patch =
        body && typeof body.settings === "object" && body.settings ? (body.settings as Record<string, unknown>) : body;
      return saveServiceSettings(sql, auth.tenantId, (patch || {}) as Partial<ServiceSettingsInput>, auth.tenantName);
    },
    { manage: "settings" }
  );
}
