"use client";
// @ts-nocheck

import { useCallback, type MouseEvent, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { buildDrilldownHref, type DrilldownDash, type DrilldownQuery } from "../lib/drilldown";
import { mergeProductParams, parseCsvList } from "../lib/inventoryQuery";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";

function inferDash(pathname: string, searchParams: URLSearchParams): DrilldownDash {
  const fromParam = searchParams.get("dash");
  if (
    fromParam === "orders" ||
    fromParam === "quotes" ||
    fromParam === "invoice" ||
    fromParam === "ar-open" ||
    fromParam === "ar-paid" ||
    fromParam === "ap-open" ||
    fromParam === "ap-paid" ||
    fromParam === "inventory" ||
    fromParam === "purchasing" ||
    fromParam === "returns"
  ) {
    return fromParam;
  }
  if (pathname.startsWith("/open-order-dash") || pathname.startsWith("/what-if/open-orders")) {
    if (pathname.indexOf("/quotes") >= 0 || pathname.indexOf("/customer-breakdown") >= 0) return "quotes";
    return "orders";
  }
  if (pathname.startsWith("/ar-ap-dash") || pathname.startsWith("/what-if/ar") || pathname.startsWith("/what-if/ap")) {
    if (pathname.indexOf("/ap-payments") >= 0 || pathname.indexOf("/what-if/ap/payments") >= 0) return "ap-paid";
    if (pathname.indexOf("/ap-open") >= 0 || pathname.startsWith("/what-if/ap")) return "ap-open";
    if (pathname.indexOf("/paid") >= 0) return "ar-paid";
    return "ar-open";
  }
  if (pathname.startsWith("/inventory-dash") || pathname.startsWith("/what-if/inventory")) return "inventory";
  if (pathname.startsWith("/purchasing-dash") || pathname.startsWith("/what-if/purchasing")) return "purchasing";
  if (pathname.startsWith("/returns-dash") || pathname.startsWith("/what-if/returns")) return "returns";
  return "invoice";
}

export function useDrillMenu() {
  const { year, month, salesman, branch, productLine, priceGroup, tenantId } = useInvoiceQuery();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const dash = inferDash(pathname, searchParams);

  const hrefFor = useCallback(
    (query: DrilldownQuery) => {
      const currentUrl = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
      const nextDash = query.dash ?? dash;
      const inventory = nextDash === "inventory";
      const purchasing = nextDash === "purchasing";
      const href = buildDrilldownHref({
        warehouse: searchParams.get("warehouse") || undefined,
        writer: searchParams.get("writer") || undefined,
        customer: searchParams.get("customer") || undefined,
        vendor: searchParams.get("vendor") || undefined,
        buyer: searchParams.get("buyer") || undefined,
        product: (function () {
          const products = mergeProductParams(parseCsvList(searchParams, "product"), searchParams.get("prod"));
          return products.length ? products.join(",") : undefined;
        })(),
        rank: searchParams.get("rank") || undefined,
        line: searchParams.get("line") || undefined,
        demand: searchParams.get("demand") || undefined,
        valueAnalysis: searchParams.get("valueAnalysis") || undefined,
        payStatus: searchParams.get("payStatus") || undefined,
        shpvia: searchParams.get("shpvia") || undefined,
        age: searchParams.get("age") || undefined,
        dueBucket: searchParams.get("dueBucket") || undefined,
        terms: searchParams.get("terms") || undefined,
        overdue: searchParams.get("overdue") || undefined,
        discounted: searchParams.get("discounted") || undefined,
        paidOnTime: searchParams.get("paidOnTime") || undefined,
        gl: searchParams.get("gl") || undefined,
        status: searchParams.get("status") || undefined,
        expireDays: searchParams.get("expireDays") || undefined,
        state: searchParams.get("state") || undefined,
        ...query,
        dash: nextDash,
        year: inventory ? undefined : query.year ?? year,
        month: inventory ? undefined : query.month ?? month,
        salesman: inventory || purchasing ? undefined : query.salesman ?? salesman,
        branch: inventory ? undefined : query.branch ?? branch,
        productLine: query.productLine ?? (productLine || undefined),
        priceGroup: query.priceGroup ?? (priceGroup || undefined),
        tenant: query.tenant ?? query.tenantTag ?? (tenantId || undefined),
        whatIf: searchParams.get("whatIf") || undefined,
        from: query.from ?? currentUrl,
      });
      if (pathname.indexOf("/what-if") === 0 && href.indexOf("/invoice-dash/drilldown") === 0) {
        return "/what-if/invoice/drilldown" + href.slice("/invoice-dash/drilldown".length);
      }
      if (pathname.indexOf("/what-if") === 0 && href.indexOf("/open-order-dash/drilldown") === 0) {
        return "/what-if/open-orders/drilldown" + href.slice("/open-order-dash/drilldown".length);
      }
      if (pathname.indexOf("/what-if") === 0 && href.indexOf("/returns-dash/drilldown") === 0) {
        return "/what-if/returns/drilldown" + href.slice("/returns-dash/drilldown".length);
      }
      if (pathname.indexOf("/what-if/ar") === 0 && href.indexOf("/ar-ap-dash/drilldown") === 0) {
        return "/what-if/ar/drilldown" + href.slice("/ar-ap-dash/drilldown".length);
      }
      if (pathname.indexOf("/what-if/ap") === 0 && href.indexOf("/ar-ap-dash/drilldown") === 0) {
        return "/what-if/ap/drilldown" + href.slice("/ar-ap-dash/drilldown".length);
      }
      if (pathname.indexOf("/what-if/inventory") === 0 && href.indexOf("/inventory-dash/drilldown") === 0) {
        return "/what-if/inventory/drilldown" + href.slice("/inventory-dash/drilldown".length);
      }
      if (pathname.indexOf("/what-if/purchasing") === 0 && href.indexOf("/purchasing-dash/drilldown") === 0) {
        return "/what-if/purchasing/drilldown" + href.slice("/purchasing-dash/drilldown".length);
      }
      return href;
    },
    [branch, dash, month, pathname, productLine, priceGroup, salesman, searchParams, tenantId, year]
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
