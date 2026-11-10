"use client";

import React from "react";
import { CardError } from "./chrome";
import { OPS_SLICES_ERROR } from "../lib/opsOverviewMode";

export default function OpsOverviewSliceRetry({
  error,
  onRetry,
  kicker,
}: {
  error?: string | null;
  onRetry?: () => void;
  kicker?: string;
}) {
  if (error && error !== OPS_SLICES_ERROR) console.error(error);
  return (
    <div>
      <CardError kicker={kicker} error={OPS_SLICES_ERROR} />
      {onRetry ? (
        <button type="button" className="ui-btn mt-3 text-xs" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}
