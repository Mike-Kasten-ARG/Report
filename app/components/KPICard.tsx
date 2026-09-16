"use client";

import Link from "next/link";
import { useDrillMenu } from "./ContextMenu";
import type { DrilldownQuery } from "../lib/drilldown";

interface KPICardProps {
  title: string;
  value: string;
  trend?: string;
  trendUp?: boolean;
  subtitle?: string;
  drilldown?: DrilldownQuery;
  valueClassName?: string;
}

export default function KPICard({ title, value, trend, trendUp, subtitle, drilldown, valueClassName }: KPICardProps) {
  const { bind } = useDrillMenu();
  const handlers = drilldown ? bind(drilldown) : null;

  const card = (
    <>
      <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted mb-1.5">{title}</p>
      <p className={`text-xl sm:text-2xl font-semibold tracking-tight break-words ${valueClassName || "text-white"}`}>{value}</p>
      {trend && (
        <p className={`text-sm mt-1.5 ${trendUp ? "text-green-400" : "text-red-400"}`}>
          {trendUp ? "→" : "↓"} {trend}
        </p>
      )}
      {subtitle && <p className="text-xs text-m-text-muted mt-1.5 leading-relaxed">{subtitle}</p>}
      {drilldown && <p className="text-[11px] text-m-text-muted/80 mt-2">Tap for raw data</p>}
    </>
  );

  const className =
    "group block bg-m-card rounded-xl p-4 sm:p-5 border border-m-border hover:border-m-accent/50 transition-colors";

  if (handlers) {
    return (
      <Link
        href={handlers.href}
        className={`${className} cursor-pointer`}
        title={handlers.title}
        onContextMenu={handlers.onContextMenu}
      >
        {card}
      </Link>
    );
  }

  return <div className={className}>{card}</div>;
}
