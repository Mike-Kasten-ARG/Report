import { staleBadgeLabel, staleBadgeTitle, type CrmStaleMark } from "../../lib/crm/stalePipeline";

export default function OpportunityStaleBadge({
  mark,
  size = "table",
}: {
  mark?: Pick<CrmStaleMark, "stale" | "lastActivityAt" | "lastActivitySource" | "idleDays" | "staleDays"> | null;
  size?: "table" | "card";
}) {
  if (!mark || !mark.stale) return null;
  const compact = size === "card";
  return (
    <span
      className={
        "inline-flex items-center rounded-full border border-red-500/50 bg-red-500/20 font-semibold uppercase tracking-wide text-red-200 " +
        (compact ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]")
      }
      data-testid="opp-stale-badge"
      title={staleBadgeTitle(mark)}
      aria-label={staleBadgeTitle(mark)}
    >
      {staleBadgeLabel(mark)}
    </span>
  );
}
