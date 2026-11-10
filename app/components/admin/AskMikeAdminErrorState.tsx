import type { ReactNode } from "react";
import { ASK_MIKE_ADMIN_ERROR_TITLE } from "../../lib/auth/askMikeAdmin";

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
  return (
    <div>
      <div className="ui-error" role="alert">
        <p className="font-medium text-alert-critical">{title}</p>
        <p className="mt-1 text-sm text-commentary">{error}</p>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}
