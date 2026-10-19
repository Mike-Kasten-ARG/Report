"use client";

import { tenantChartLegendItems } from "../../lib/combinedChartLabel";

export default function TenantChartLegend({ rows }: { rows: any[] }) {
  const items = tenantChartLegendItems(rows);
  if (!items.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-3" data-testid="tenant-chart-legend">
      {items.map(function (item) {
        return (
          <li key={item.tag} className="inline-flex items-center gap-1.5 text-[11px] text-m-text-muted">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: item.color }} aria-hidden="true" />
            {item.label}
          </li>
        );
      })}
    </ul>
  );
}
