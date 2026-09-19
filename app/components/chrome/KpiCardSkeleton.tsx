import CardShell from "./CardShell";

export type KpiCardSkeletonProps = {
  tone?: "primary" | "secondary";
  className?: string;
};

/** Matches KPICard: kicker, value, optional trend, commentary. */
export default function KpiCardSkeleton({ tone = "secondary", className }: KpiCardSkeletonProps) {
  return (
    <CardShell className={className} kicker={<span className="ui-skel ui-skel-label" />}>
      <div
        className={
          "ui-skel " + (tone === "primary" ? "ui-skel-kpi-primary" : "ui-skel-kpi-secondary")
        }
      />
      <div className="ui-skel ui-skel-line mt-2 w-2/3" />
    </CardShell>
  );
}

export function KpiStripSkeleton({
  count,
  primaryIndex = 0,
}: {
  count: number;
  primaryIndex?: number;
}) {
  const cards = [];
  for (let i = 0; i < count; i++) {
    cards.push(
      <KpiCardSkeleton key={i} tone={i === primaryIndex ? "primary" : "secondary"} />
    );
  }
  return cards;
}
