"use client";

import Link from "next/link";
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
  const { bind } = useDrillMenu();
  const handlers = bind(drilldown);

  return (
    <Link
      href={handlers.href}
      className={`cursor-pointer ${className}`}
      title={handlers.title}
      onContextMenu={handlers.onContextMenu}
    >
      {children}
    </Link>
  );
}
