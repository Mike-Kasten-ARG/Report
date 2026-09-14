"use client";

import { useDrillMenu } from "./ContextMenu";
import type { DrilldownQuery } from "../lib/drilldown";

export default function Drillable({
  children,
  drilldown,
  className = "",
}: {
  children: React.ReactNode;
  drilldown: DrilldownQuery;
  className?: string;
}) {
  const { onContextMenu, menuNode } = useDrillMenu();

  return (
    <div
      className={`cursor-context-menu ${className}`}
      title="Right-click to view raw data"
      onContextMenu={(e) => onContextMenu(e, drilldown)}
    >
      {children}
      {menuNode}
    </div>
  );
}
