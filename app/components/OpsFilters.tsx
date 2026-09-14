"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterSelect } from "./OpenOrderControls";

export default function OpsFilters({
  warehouses,
  writers,
  yearMonths,
  warehouse,
  writer,
  yearMonth,
}: {
  warehouses: string[];
  writers: string[];
  yearMonths: string[];
  warehouse: string;
  writer: string;
  yearMonth: string;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") params.delete(key);
      else params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  const setYearMonth = useCallback(
    (value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") {
        params.delete("month");
      } else {
        const parts = String(value).split("-");
        const year = parts[0];
        const month = parseInt(parts[1] || "0", 10);
        if (year) params.set("year", year);
        if (month >= 1 && month <= 12) params.set("month", String(month));
      }
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  return (
    <div className="flex flex-wrap items-end gap-3">
      <FilterSelect
        title="WHSE"
        value={warehouse}
        options={warehouses || []}
        allLabel="All warehouses"
        onChange={(v) => setParam("warehouse", v)}
      />
      <FilterSelect
        title="WRITER.NAME"
        value={writer}
        options={writers || []}
        allLabel="All writers"
        onChange={(v) => setParam("writer", v)}
      />
      <FilterSelect
        title="YearMonth"
        value={yearMonth}
        options={yearMonths || []}
        allLabel="All months"
        onChange={setYearMonth}
      />
    </div>
  );
}
