"use client";

import type { ServiceJobTab } from "../../../lib/service/routes";

export default function JobTabs({
  tab,
  estimateCount,
  onTab,
}: {
  tab: ServiceJobTab;
  estimateCount: number;
  onTab: (tab: ServiceJobTab) => void;
}) {
  const items: { id: ServiceJobTab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "estimates", label: "Estimates (" + estimateCount + ")" },
    { id: "invoice", label: "Invoice" },
  ];
  return (
    <div className="mt-4 flex gap-4 border-b border-m-border">
      {items.map(function (item) {
        const active = tab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={function () {
              onTab(item.id);
            }}
            className={
              "min-h-11 border-b-2 px-1 text-sm font-semibold " +
              (active ? "border-m-accent text-m-text" : "border-transparent text-m-text-muted")
            }
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
