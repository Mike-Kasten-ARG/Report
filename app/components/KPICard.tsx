"use client";
// @ts-nocheck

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
  href?: string;
  valueClassName?: string;
}

export default function KPICard({ title, value, trend, trendUp, subtitle, drilldown, href, valueClassName }: KPICardProps) {
  const { bind } = useDrillMenu();
  const handlers = !href && drilldown ? bind(drilldown) : null;
  const to = href || (handlers ? handlers.href : "");

  const card = (
    <>
      <p className="text-sm text-m-text-muted mb-1">{title}</p>
      <p className={`text-2xl font-bold ${valueClassName || "text-white"}`}>{value}</p>
      {trend && (
        <p className={`text-sm mt-1 ${trendUp ? "text-green-400" : "text-red-400"}`}>
          {trendUp ? "→" : "↓"} {trend}
        </p>
      )}
      {subtitle && <p className="text-xs text-m-text-muted mt-1">{subtitle}</p>}
      {href ? (
        <p className="text-[10px] text-m-text-muted mt-2">Open dashboard</p>
      ) : drilldown ? (
        <p className="text-[10px] text-m-text-muted mt-2">Click for raw data</p>
      ) : null}
    </>
  );

  const className =
    "group block bg-m-card rounded-lg p-5 border border-m-border hover:border-m-accent/50 transition-colors";

  if (to) {
    return (
      <Link
        href={to}
        className={`${className} cursor-pointer`}
        title={handlers ? handlers.title : title}
        onContextMenu={handlers ? handlers.onContextMenu : undefined}
      >
        {card}
      </Link>
    );
  }

  return <div className={className}>{card}</div>;
}
