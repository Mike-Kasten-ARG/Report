"use client";

import { useEffect, useState } from "react";
import { formatLocalDateTime } from "../lib/format/display";

/**
 * Renders a last-updated / freshness timestamp in the viewer's local zone.
 * Formats after mount so SSR HTML stays empty and does not hydrate-mismatch.
 */
export function LocalTimestamp({
  value,
  empty = "—",
  className,
}: {
  value?: unknown;
  empty?: string;
  className?: string;
}) {
  const [label, setLabel] = useState("");

  useEffect(
    function () {
      setLabel(formatLocalDateTime(value, empty));
    },
    [value, empty]
  );

  if (!label) return null;
  return <span className={className}>{label}</span>;
}

export function AsOfStamp({
  value,
  fallback = "snapshot",
}: {
  value?: unknown;
  fallback?: string;
}) {
  if (value == null || value === "") return <>as of {fallback}</>;
  return (
    <>
      as of <LocalTimestamp value={value} empty={fallback} />
    </>
  );
}
