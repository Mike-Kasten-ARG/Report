"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterSearchSelect } from "./OpenOrderControls";

export default function ReturnsFilters({
  customers,
  products,
  customer,
  product,
}: {
  customers: string[];
  products: string[];
  customer: string;
  product: string;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") params.delete(key);
      else params.set(key, value);
      params.delete("page");
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  return (
    <div className="flex flex-wrap items-end gap-3">
      <FilterSearchSelect
        title="Customer"
        value={customer}
        options={customers || []}
        allLabel="All customers"
        searchPlaceholder="Search customers"
        onChange={(v: string) => setParam("customer", v)}
      />
      <FilterSearchSelect
        title="Product"
        value={product}
        options={products || []}
        allLabel="All products"
        searchPlaceholder="Search products"
        onChange={(v: string) => setParam("product", v)}
      />
    </div>
  );
}
