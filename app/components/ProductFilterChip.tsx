"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { tenantDisplayLabel } from "../lib/auth/tenantFilter";
import { clearProductFilterParams, parseProductFilter } from "../lib/productFilter";

export default function ProductFilterChip() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const parsed = parseProductFilter(searchParams);
  const product = parsed.product;
  const clear = useCallback(
    function () {
      const params = clearProductFilterParams(new URLSearchParams(searchParams.toString()));
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  if (!product) return null;
  const tenantLabel = parsed.productTenant
    ? tenantDisplayLabel({ companyTag: parsed.productTenant })
    : "";
  const value = tenantLabel ? tenantLabel + " · " + product : product;

  return (
    <span
      data-testid="product-filter-chip"
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-m-accent/40 bg-m-accent/10 px-2.5 py-1 text-[12px] leading-4 text-white"
    >
      <span className="shrink-0 text-m-text-muted">SKU</span>
      <span className="min-w-0 truncate font-medium">{value}</span>
      <button
        type="button"
        onClick={clear}
        data-testid="product-filter-chip-clear"
        aria-label="Remove SKU filter"
        className="ml-0.5 rounded-full px-1 text-m-text-muted hover:bg-m-card hover:text-white"
      >
        ×
      </button>
    </span>
  );
}
