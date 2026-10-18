"use client";
// @ts-nocheck

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterSearchSelect, FilterSelect } from "./OpenOrderControls";

export default function PurchasingFilters({
  vendors,
  buyers,
  warehouses,
  vendor,
  buyer,
  warehouse,
  showBuyer = true,
}: {
  vendors: string[];
  buyers: string[];
  warehouses: string[];
  vendor: string;
  buyer: string;
  warehouse: string;
  showBuyer?: boolean;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") params.delete(key);
      else params.set(key, value);
      if (key !== "po") params.delete("po");
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  return (
    <div className="flex flex-wrap items-end gap-3">
      <FilterSearchSelect
        title="Vendor"
        value={vendor}
        options={vendors || []}
        allLabel="All vendors"
        searchPlaceholder="Search vendors"
        onChange={(v) => setParam("vendor", v)}
      />
      {showBuyer ? (
        <FilterSearchSelect
          title="Buyer"
          value={buyer}
          options={buyers || []}
          allLabel="All buyers"
          searchPlaceholder="Search buyers"
          onChange={(v) => setParam("buyer", v)}
        />
      ) : null}
      <FilterSelect
        title="Warehouse"
        value={warehouse}
        options={warehouses || []}
        allLabel="All warehouses"
        onChange={(v) => setParam("warehouse", v)}
      />
    </div>
  );
}
