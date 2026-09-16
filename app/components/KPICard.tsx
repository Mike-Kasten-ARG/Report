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
      <p className="text-sm text-m-text-muted mb-1">{title}</p>
      <p className={`text-xl sm:text-2xl font-bold break-words ${valueClassName || "text-white"}`}>{value}</p>
      {trend && (
        <p className={`text-sm mt-1 ${trendUp ? "text-green-400" : "text-red-400"}`}>
          {trendUp ? "→" : "↓"} {trend}
        </p>
      )}
      {subtitle && <p className="text-xs text-m-text-muted mt-1">{subtitle}</p>}
      {drilldown && <p className="text-[10px] text-m-text-muted mt-2">Click for raw data</p>}
    </>
  );

  const className =
    "group block bg-m-card rounded-lg p-4 sm:p-5 border border-m-border hover:border-m-accent/50 transition-colors";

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
