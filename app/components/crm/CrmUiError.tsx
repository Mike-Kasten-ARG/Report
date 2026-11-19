import { isPickOneTenantError, PICK_ONE_COMPANY, PICK_ONE_TENANT } from "../../lib/tenantScopeConstants";
import { PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";
import { UiError } from "../UiStates";
import CrmPickOneCompany from "./CrmPickOneCompany";
import CrmSelectTenant from "./CrmSelectTenant";

function crmUiErrorText(error: unknown): string {
  if (typeof error === "string") return error.trim();
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message || "").trim();
  }
  return String(error == null ? "" : error).trim();
}

export default function CrmUiError({ title, error }: { title?: string; error: unknown }) {
  const text = crmUiErrorText(error);
  if (text === "Select a tenant") {
    return <CrmSelectTenant title={title} />;
  }
  if (text === PICK_ONE_COMPANY || text === PICK_ONE_TENANT || isPickOneTenantError(error) || isPickOneTenantError(text)) {
    return <CrmPickOneCompany title={title} />;
  }
  return <UiError title={title} error={PUBLIC_UI_ERROR_MESSAGE} />;
}
