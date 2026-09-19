export type FreshnessBadge = {
  stale: boolean;
  relative: string;
  nyLabel: string;
};

export function badgeFromFreshness(data: {
  stale?: unknown;
  overall?: { relative?: unknown; nyLabel?: unknown } | null;
}): FreshnessBadge {
  const overall = data && data.overall ? data.overall : {};
  return {
    stale: data && data.stale === true,
    relative: String((overall && overall.relative) || "").trim(),
    nyLabel: String((overall && overall.nyLabel) || "").trim(),
  };
}

export function freshnessBadgeText(badge: FreshnessBadge): string {
  if (!badge.stale) return "";
  if (badge.relative) return "Stale · " + badge.relative;
  if (badge.nyLabel) return "Stale · " + badge.nyLabel;
  return "Stale";
}
