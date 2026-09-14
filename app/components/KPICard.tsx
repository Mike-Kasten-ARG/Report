"use client";

import { useDrillMenu } from "./ContextMenu";
import type { DrilldownQuery } from "../lib/drilldown";

interface KPICardProps {
  title: string;
  value: string;
  trend?: string;
  trendUp?: boolean;
  subtitle?: string;
  drilldown?: DrilldownQuery;
}

export default function KPICard({ title, value, trend, trendUp, subtitle, drilldown }: KPICardProps) {
  const { onContextMenu, menuNode } = useDrillMenu();

  return (
    <div
      className={`group bg-m-card rounded-lg p-5 border border-m-border hover:border-m-accent/50 transition-colors ${
        drilldown ? "cursor-context-menu" : ""
      }`}
      title={drilldown ? "Right-click to view raw data" : undefined}
      onContextMenu={drilldown ? (e) => onContextMenu(e, drilldown) : undefined}
    >
      <p className="text-sm text-m-text-muted mb-1">{title}</p>
      <p className="text-2xl font-bold text-white">{value}</p>
      {trend && (
        <p className={`text-sm mt-1 ${trendUp ? "text-green-400" : "text-red-400"}`}>
          {trendUp ? "→" : "↓"} {trend}
        </p>
      )}
      {subtitle && <p className="text-xs text-m-text-muted mt-1">{subtitle}</p>}
      {drilldown && (
        <p className="text-[10px] text-m-text-muted mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
          Right-click for raw data
        </p>
      )}
      {menuNode}
    </div>
  );
}
