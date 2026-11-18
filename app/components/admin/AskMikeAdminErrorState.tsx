import type { ReactNode } from "react";
import { ASK_MIKE_ADMIN_ERROR_TITLE } from "../../lib/auth/askMikeAdmin";
import { adminUiErrorText } from "../../lib/http/publicErrorMessage";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";
import PickOneTenantNotice from "../PickOneTenantNotice";

/** Error Admin surface — never a blank shell. */
export default function AskMikeAdminErrorState({
  title = ASK_MIKE_ADMIN_ERROR_TITLE,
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
  return (
    <div>
      <div className="ui-error" role="alert">
        <p className="font-medium text-alert-critical">{title}</p>
        <p className="mt-1 text-sm text-commentary">{adminUiErrorText(error)}</p>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}
