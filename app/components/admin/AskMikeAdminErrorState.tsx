import type { ReactNode } from "react";
import { ASK_MIKE_ADMIN_ERROR_TITLE, ASK_MIKE_ADMIN_SAVE_ERROR_TITLE } from "../../lib/auth/askMikeAdmin";
import { SALESMAN_NEED_CODES } from "../../lib/auth/salesmanFilter";
import { adminUiErrorText } from "../../lib/http/publicErrorMessage";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";
import PickOneTenantNotice from "../PickOneTenantNotice";

function isSalesmanSaveError(error: string) {
  if (error === SALESMAN_NEED_CODES) return true;
  return /^Salesman code .+ is not a salesperson code on this company's books\.$/.test(String(error || ""));
}

function headingFor(error: string, title?: string) {
  if (title) return title;
  if (isSalesmanSaveError(error)) return ASK_MIKE_ADMIN_SAVE_ERROR_TITLE;
  return ASK_MIKE_ADMIN_ERROR_TITLE;
}

/** Error Admin surface — never a blank shell. */
export default function AskMikeAdminErrorState({
  title,
  error,
  action,
}: {
  title?: string;
  error: string;
  action?: ReactNode;
}) {
  if (isPickOneTenantError(error)) {
    return <PickOneTenantNotice />;
  }
  const heading = headingFor(error, title);
  return (
    <div>
      <div className="ui-error" role="alert">
        <p className="font-medium text-alert-critical">{heading}</p>
        <p className="mt-1 text-sm text-commentary">{adminUiErrorText(error)}</p>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}
