import { CRM_SELECT_TENANT, isCrmPageAuthCopy } from "../../lib/crm/schemaErrors";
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
  if (text === CRM_SELECT_TENANT) {
    return <CrmSelectTenant title={title} />;
  }
  if (text === PICK_ONE_COMPANY || text === PICK_ONE_TENANT || isPickOneTenantError(error) || isPickOneTenantError(text)) {
    return <CrmPickOneCompany title={title} />;
  }
  if (isCrmPageAuthCopy(text)) {
    return (
      <div>
        {title ? <h1 className="mb-6 text-2xl font-semibold tracking-tight text-white">{title}</h1> : null}
        <div className="ui-error" role="alert">
          <p className="font-medium text-alert-critical">{text}</p>
        </div>
      </div>
    );
  }
  return <UiError title={title} error={PUBLIC_UI_ERROR_MESSAGE} />;
}
