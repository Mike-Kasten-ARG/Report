"use client";

import React from "react";
import { CardError } from "./chrome";

export default function OpsOverviewSliceRetry({
  error,
  onRetry,
  kicker,
}: {
  error?: string | null;
  onRetry?: () => void;
  kicker?: string;
}) {
  return (
    <div>
      <CardError kicker={kicker} error={error || "Charts did not finish loading."} />
      {onRetry ? (
        <button type="button" className="ui-btn mt-3 text-xs" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}
