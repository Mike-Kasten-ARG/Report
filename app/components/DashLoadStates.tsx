import type { ReactNode } from "react";
import { formatAsOf, hasClockTime } from "../lib/format/display";
import { LocalTimestamp } from "./LocalTimestamp";

/** Theme-aware pulse bar. Dark stays white/10–15; Light uses muted ink. */
export function KpiSkelBar({
  strong,
  className,
}: {
  strong?: boolean;
  className: string;
}) {
  return (
    <span
      className={
        "rounded " +
        (strong ? "bg-m-skel-strong" : "bg-m-skel") +
        " motion-safe:animate-pulse " +
        className
      }
      aria-hidden="true"
    />
  );
}

export function KpiSkeleton({ tall }: { tall?: boolean }) {
  return (
    <div
      className={
        "rounded-xl border border-m-border bg-m-card p-4 sm:p-5 " + (tall ? "h-[7.5rem]" : "h-[5.5rem]")
      }
      aria-hidden="true"
    >
      <KpiSkelBar className="block h-2.5 w-20 mb-3" />
      <KpiSkelBar strong className="block h-6 w-28 mb-3" />
      <KpiSkelBar className="block h-2 w-32" />
    </div>
  );
}

export function KpiSkeletonGrid({
  count,
  colsClass = "grid-cols-2 lg:grid-cols-4",
  tall,
}: {
  count: number;
  colsClass?: string;
  tall?: boolean;
}) {
  const cards = [];
  for (let i = 0; i < count; i++) {
    cards.push(<KpiSkeleton key={i} tall={tall} />);
  }
  return <div className={"grid gap-4 mb-8 " + colsClass}>{cards}</div>;
}

export function ChartSkeleton({ heightClass = "h-64" }: { heightClass?: string }) {
  return (
    <div
      className={heightClass + " rounded-xl border border-m-border bg-m-card animate-pulse mb-8"}
      aria-hidden="true"
    />
  );
}

export function TableSkeleton({ rows = 4, title }: { rows?: number; title?: string }) {
  const lines = [];
  for (let i = 0; i < rows; i++) {
    lines.push(<div key={i} className="h-10 rounded bg-white/5 animate-pulse mb-2" />);
  }
  return (
    <div className="bg-m-card rounded-lg p-5 border border-m-border mb-8">
      {title ? (
        <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">{title}</p>
      ) : null}
      {lines}
    </div>
  );
}

export function CommentarySkeleton() {
  return (
    <div className="bg-m-card rounded-xl p-6 border border-m-accent/40 mb-6 animate-pulse" aria-hidden="true">
      <div className="h-2.5 w-24 rounded bg-m-accent/30 mb-4" />
      <div className="h-4 w-full rounded bg-white/10 mb-2" />
      <div className="h-4 w-5/6 rounded bg-white/10 mb-2" />
      <div className="h-4 w-2/3 rounded bg-white/10" />
    </div>
  );
}

export function DataTimestamp({
  asOf,
  calculatedAt,
  cachedAt,
  refreshing,
  extra,
}: {
  asOf?: string | null;
  calculatedAt?: string | null;
  cachedAt?: string | null;
  refreshing?: boolean;
  extra?: string;
}) {
  const asOfHasClock = asOf ? hasClockTime(asOf) : false;
  const asOfLabel = asOf && !asOfHasClock ? formatAsOf(asOf, "") : "";
  const bits: ReactNode[] = [];
  if (asOf && asOfHasClock) {
    bits.push(
      <span key="asof">
        As of <LocalTimestamp value={asOf} />
      </span>
    );
  } else if (asOfLabel) {
    bits.push(<span key="asof">{asOfLabel}</span>);
  }
  if (calculatedAt) {
    bits.push(
      <span key="calc">
        calculated <LocalTimestamp value={calculatedAt} />
      </span>
    );
  }
  if (cachedAt) {
    bits.push(
      <span key="cache">
        cached <LocalTimestamp value={cachedAt} />
      </span>
    );
    if (refreshing) bits.push(<span key="refresh">refreshing</span>);
  }
  if (extra) bits.push(<span key="extra">{extra}</span>);
  const out: ReactNode[] = [];
  for (let i = 0; i < bits.length; i++) {
    if (i) out.push(" · ");
    out.push(bits[i]);
  }
  return (
    <p className="text-sm text-m-text-muted mb-2 leading-relaxed" data-testid="data-timestamp">
      {out}
    </p>
  );
}

export function LoadStatus({
  loading,
  filling,
  fromCache,
  personality,
}: {
  loading?: boolean;
  filling?: boolean;
  fromCache?: boolean;
  personality?: string;
}) {
  if (!loading && !filling) return <div className="mb-4" />;
  const copy = personality || (fromCache ? "Checking the books again…" : "Mike is still looking at the books.");
  return (
    <p className="text-[11px] text-m-accent mb-4" role="status">
      {copy}
    </p>
  );
}

export function DashEmpty({ children }: { children: ReactNode }) {
  return <div className="ui-empty">{children}</div>;
}

export function DashPageSkeleton({
  title,
  kpis = 4,
  charts = 1,
  tables = 0,
}: {
  title?: string;
  kpis?: number;
  charts?: number;
  tables?: number;
}) {
  const extras = [];
  for (let i = 0; i < charts; i++) extras.push(<ChartSkeleton key={"chart-" + i} />);
  for (let i = 0; i < tables; i++) extras.push(<TableSkeleton key={"table-" + i} rows={4} />);
  return (
    <div>
      {title ? <h1 className="text-2xl font-bold text-white mb-2">{title}</h1> : null}
      <p className="text-sm text-m-text-muted mb-4" role="status">
        Reading the books… KPIs first.
      </p>
      {kpis > 0 ? <KpiSkeletonGrid count={kpis} /> : null}
      {extras}
    </div>
  );
}
