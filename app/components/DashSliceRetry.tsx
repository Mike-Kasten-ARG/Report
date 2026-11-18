"use client";

import { DASH_SLICES_ERROR, logDashSliceError } from "../lib/dashSliceLoad";

export default function DashSliceRetry({
  error,
  onRetry,
  kicker,
}: {
  error?: string | null;
  onRetry?: () => void;
  kicker?: string;
}) {
  logDashSliceError(error, DASH_SLICES_ERROR);
  return (
    <div>
      {kicker ? <p className="text-[11px] font-medium uppercase tracking-wider text-commentary mb-1">{kicker}</p> : null}
      <p className="text-sm font-medium text-alert-critical">{DASH_SLICES_ERROR}</p>
      {onRetry ? (
        <button type="button" className="ui-btn mt-2 text-xs" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}
