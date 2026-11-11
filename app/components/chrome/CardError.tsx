import React, { type ReactNode } from "react";
import { COPY } from "../../lib/copy/format";
import { PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";
import Icon from "../icons/Icon";
import PickOneTenantNotice from "../PickOneTenantNotice";
import CardShell from "./CardShell";

export type CardErrorProps = {
  kicker?: ReactNode;
  title?: ReactNode;
  error: string;
  className?: string;
};

/** Error card matching finished layout. Reserved --alert-critical only. */
export default function CardError({
  kicker = COPY.needsAttention,
  title,
  error,
  className,
}: CardErrorProps) {
  if (isPickOneTenantError(error)) {
    return <PickOneTenantNotice />;
  }
  return (
    <CardShell tone="alert" kicker={kicker} title={title} className={className}>
      <div className="flex items-start gap-3">
        <span className="icon-well icon-well-square shrink-0 text-alert-critical">
          <Icon name="triangle-alert" size={20} />
        </span>
        <div>
          <p className="text-sm font-medium text-alert-critical">This card could not load.</p>
          <p className="mt-1 text-sm leading-relaxed text-commentary">{PUBLIC_UI_ERROR_MESSAGE}</p>
        </div>
      </div>
    </CardShell>
  );
}
