import { isPickOneTenantError, PICK_ONE_COMPANY } from "../../lib/tenantScopeConstants";
import { crmUserFacingError } from "../../lib/crm/userFacing";
import { PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";
import { UiError } from "../UiStates";
import CrmPickOneCompany from "./CrmPickOneCompany";
import CrmSelectTenant from "./CrmSelectTenant";

export default function CrmUiError({ title, error }: { title?: string; error: unknown }) {
  const text = crmUserFacingError(error);
  if (text === "Select a tenant") {
    return <CrmSelectTenant title={title} />;
  }
  if (text === PICK_ONE_COMPANY || isPickOneTenantError(error) || isPickOneTenantError(text)) {
    return <CrmPickOneCompany title={title} />;
  }
  return <UiError title={title} error={PUBLIC_UI_ERROR_MESSAGE} />;
}
