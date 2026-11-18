"use client";

import DashSliceRetry from "./DashSliceRetry";

export default function OpsOverviewSliceRetry({
  error,
  onRetry,
  kicker,
}: {
  error?: string | null;
  onRetry?: () => void;
  kicker?: string;
}) {
  return <DashSliceRetry error={error} onRetry={onRetry} kicker={kicker} />;
}
