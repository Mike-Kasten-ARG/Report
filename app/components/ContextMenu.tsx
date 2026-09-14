"use client";

import { useCallback, type MouseEvent, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { buildDrilldownHref, type DrilldownQuery } from "../lib/drilldown";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";

export function useDrillMenu() {
  const { year, month, salesman, branch } = useInvoiceQuery();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();

  const hrefFor = useCallback(
    (query: DrilldownQuery) => {
      const currentUrl = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
      return buildDrilldownHref({
        ...query,
        year: query.year ?? year,
        month: query.month ?? month,
        salesman: query.salesman ?? salesman,
        branch: query.branch ?? branch,
        from: query.from ?? currentUrl,
      });
    },
    [branch, month, pathname, salesman, searchParams, year]
  );

  const go = useCallback(
    (query: DrilldownQuery, newTab = false) => {
      const href = hrefFor(query);
      if (newTab) window.open(href, "_blank", "noopener,noreferrer");
      else router.push(href);
    },
    [hrefFor, router]
  );

  const bind = useCallback(
    (query: DrilldownQuery) => {
      const href = hrefFor(query);
      return {
        href,
        title: "Click for raw data · right-click to open in a new tab",
        onContextMenu: (e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          window.open(href, "_blank", "noopener,noreferrer");
        },
      };
    },
    [hrefFor]
  );

  const onContextMenu = (e: MouseEvent, query: DrilldownQuery) => {
    e.preventDefault();
    e.stopPropagation();
    go(query, true);
  };

  return { hrefFor, go, bind, onContextMenu, menuNode: null as ReactNode };
}
