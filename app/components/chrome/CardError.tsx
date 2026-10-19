import type { ReactNode } from "react";
import { COPY } from "../../lib/copy/format";
import { isPickOneTenantError, PICK_ONE_TENANT } from "../../lib/tenantScopeConstants";
import Icon from "../icons/Icon";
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
  return (
    <CardShell tone="alert" kicker={kicker} title={title} className={className}>
      <div className="flex items-start gap-3">
        <span className="icon-well icon-well-square shrink-0 text-alert-critical">
          <Icon name="triangle-alert" size={20} />
        </span>
        <div>
          {isPickOneTenantError(error) ? (
            <>
              <p className="text-sm font-medium text-alert-critical">{PICK_ONE_TENANT}</p>
              <p className="mt-1 text-sm leading-relaxed text-commentary">
                Choose one company in the tenant picker to continue. Combined view is not available here yet.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-alert-critical">This card could not load.</p>
              <p className="mt-1 text-sm leading-relaxed text-commentary">{error}</p>
            </>
          )}
        </div>
      </div>
    </CardShell>
  );
}
