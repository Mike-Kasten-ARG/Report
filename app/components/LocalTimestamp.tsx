"use client";

import { useEffect, useState } from "react";
import { formatDateTimeET } from "../lib/format/datetime";

/**
 * Renders a last-updated / freshness timestamp in America/New_York (ET).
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
      setLabel(formatDateTimeET(value, empty));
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
