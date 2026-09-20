import type { ReactNode } from "react";
import { ASK_MIKE_ADMIN_EMPTY_BODY, ASK_MIKE_ADMIN_EMPTY_TITLE } from "../../lib/auth/askMikeAdmin";
import { UiEmpty } from "../UiStates";

/** Empty Admin surface — never a blank shell. Matches CRM empty cards. */
export default function AskMikeAdminEmptyState({
  title = ASK_MIKE_ADMIN_EMPTY_TITLE,
  body = ASK_MIKE_ADMIN_EMPTY_BODY,
  action,
}: {
  title?: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <UiEmpty>
      <p className="text-base font-semibold text-white">{title}</p>
      <p className="mx-auto mt-2 max-w-md">{body}</p>
      {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </UiEmpty>
  );
}
