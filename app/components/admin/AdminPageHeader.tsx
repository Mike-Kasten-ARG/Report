import type { ReactNode } from "react";
import { ADMIN_PRODUCT_NAME } from "../../lib/admin/routes";

/**
 * Title slot for Ask Mike Admin pages.
 * Coder 1 can wrap or replace this when Admin chrome lands.
 */
export default function AdminPageHeader(props: {
  kicker?: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">
          {props.kicker || ADMIN_PRODUCT_NAME}
        </p>
        <h1 className="text-2xl font-bold text-white mb-1">{props.title}</h1>
        {props.children ? <div className="text-sm text-m-text-muted max-w-3xl">{props.children}</div> : null}
      </div>
      {props.actions ? <div className="flex flex-wrap items-center gap-2">{props.actions}</div> : null}
    </header>
  );
}
