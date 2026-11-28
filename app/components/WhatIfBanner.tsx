"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";
import { isWhatIfPromptLanding } from "../lib/whatIf/promptCatalog";
import {
  isApWhatIfKind,
  isArWhatIfKind,
  isGlWhatIfKind,
  isInvWhatIfKind,
  isOpenOrderWhatIfKind,
  isOpsWhatIfKind,
  isPoWhatIfKind,
  isReturnsWhatIfKind,
  moneyWords,
  parseWhatIfParam,
} from "../lib/whatIf/scenario";

type Impact = {
  error?: string;
  label?: string;
  sentence?: string;
  window?: { sales: number; actualSales: number; gp: number; actualGp: number; gpPct: number; actualGpPct: number };
};

export function WhatIfBanner({ prompt }: { prompt?: boolean }) {
  const pathname = usePathname() || "";
  const searchParams = useSearchParams();
  const { suffix } = useInvoiceQuery();
  const code = searchParams.get("whatIf") || "";
  const scenario = parseWhatIfParam(code);
  const [impact, setImpact] = useState<Impact | null>(null);

  useEffect(() => {
    if (!parseWhatIfParam(code)) {
      setImpact(null);
      return;
    }
    let cancelled = false;
    setImpact(null);
    fetch("/api/what-if/summary" + suffix)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setImpact(data || { error: "Could not load the what-if." });
      })
      .catch(() => {
        if (!cancelled) setImpact({ error: "Could not load the what-if." });
      });
    return () => {
      cancelled = true;
    };
  }, [suffix, code]);

  const openOrders = isOpenOrderPath(pathname);
  const returnsDash = isReturnsPath(pathname);
  const glDash = isGlPath(pathname);
  const arDash = isArPath(pathname);
  const apDash = isApPath(pathname);
  const inventoryDash = isInventoryPath(pathname);
  const operationsDash = isOperationsPath(pathname);
  const purchasingDash = isPurchasingPath(pathname);

  if (isWhatIfPromptLanding(pathname)) return null;

  if (!scenario) {
    if (!prompt) return null;
    return (
      <div className="mb-6 rounded-lg border border-m-border bg-m-card px-4 py-3">
        <p className="text-sm text-m-text">
          {openOrders
            ? "These are the real open-order numbers."
            : returnsDash
              ? "These are the real return numbers."
              : glDash
                ? "These are the real GL numbers."
                : arDash
                  ? "These are the real AR numbers."
                  : apDash
                    ? "These are the real AP numbers."
                    : inventoryDash
                      ? "These are the real inventory numbers."
                      : operationsDash
                        ? "These are the real operations numbers."
                        : purchasingDash
                          ? "These are the real purchasing numbers."
                          : "These are the real invoice numbers."}
        </p>
        <Link href={askHref(pathname, searchParams)} className="mt-1 inline-block text-sm text-m-accent hover:underline">
          Ask a what-if to rebuild them
        </Link>
      </div>
    );
  }

  const actualHref = realNumbersHref(pathname, searchParams);
  const operational =
    isOpenOrderWhatIfKind(scenario.kind) ||
    isReturnsWhatIfKind(scenario.kind) ||
    isGlWhatIfKind(scenario.kind) ||
    isArWhatIfKind(scenario.kind) ||
    isApWhatIfKind(scenario.kind) ||
    isInvWhatIfKind(scenario.kind) ||
    isOpsWhatIfKind(scenario.kind) ||
    isPoWhatIfKind(scenario.kind);
  const book = !operational && impact && impact.window;

  return (
    <section className="mb-6 rounded-lg border border-m-accent/40 bg-m-card px-4 py-4" aria-label="What if">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-m-accent">What if</p>
          <h2 className="text-lg font-semibold text-white">{impact && impact.label ? impact.label : "Working out the what-if"}</h2>
        </div>
        <Link href={actualHref} className="text-sm text-m-text-muted hover:text-white">
          Show the real numbers
        </Link>
      </div>
      {impact && impact.error ? (
        <p className="mt-2 text-sm text-red-300" role="alert">
          {impact.error}
        </p>
      ) : (
        <p className="mt-2 text-sm text-m-text" aria-live="polite">
          {impact && impact.sentence
            ? impact.sentence
            : openOrders
              ? "Restating the open-order dashboards…"
              : returnsDash
                ? "Restating the returns dashboards…"
                : glDash
                  ? "Restating the GL dashboards…"
                  : arDash
                    ? "Restating the AR dashboards…"
                    : apDash
                      ? "Restating the AP dashboards…"
                      : inventoryDash
                        ? "Restating the inventory dashboards…"
                        : operationsDash
                          ? "Restating the operations dashboards…"
                          : purchasingDash
                            ? "Restating the purchasing dashboards…"
                            : "Restating the invoice dashboards…"}
        </p>
      )}
      {book ? (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Figure label="Merchandise sales" value={moneyWords(book.sales)} was={moneyWords(book.actualSales)} />
          <Figure label="Gross profit $" value={moneyWords(book.gp)} was={moneyWords(book.actualGp)} />
          <Figure label="Gross profit %" value={trimPct(book.gpPct)} was={trimPct(book.actualGpPct)} />
        </div>
      ) : null}
      <p className="mt-3 text-xs text-m-text-muted">
        {openOrders
          ? "Open orders, backorders, quotes, and customer breakdown all use these what-if dollars."
          : returnsDash
            ? "Returns overview, lines, customers, and products all use these what-if dollars."
            : glDash
              ? "GL Overview, P&L, cash flow, and ratios all use these what-if dollars."
              : arDash
                ? "AR Open and AR Paid use these what-if dollars."
                : apDash
                  ? "AP Open and AP Payments use these what-if dollars."
                  : inventoryDash
                    ? "Overview, value, GMROI, and shorts use these what-if dollars. Frozen MoM stays as captured."
                    : operationsDash
                      ? "Fill, backorders, writers, invoice-to-ship, and warehouse use these what-if numbers. Open-order aging stays on Open Orders."
                      : purchasingDash
                        ? "Overview, open POs, vendors, receipts, and late inbound use these what-if dollars. Inventory shorts stay on Inventory."
                        : "Overview, margin, trends, products, customers, states, and ship via all use these what-if dollars."}
      </p>
    </section>
  );
}

function Figure({ label, value, was }: { label: string; value: string; was: string }) {
  return (
    <div className="rounded-lg border border-m-border px-3 py-2">
      <p className="text-xs text-m-text-muted">{label}</p>
      <p className="text-lg font-semibold text-white">{value}</p>
      <p className="text-xs text-m-text-muted">was {was}</p>
    </div>
  );
}

function trimPct(n: number) {
  return String(Math.round(n * 100) / 100) + "%";
}

function askHref(pathname: string, searchParams: { toString(): string }) {
  const params = new URLSearchParams(searchParams.toString());
  params.delete("whatIf");
  const qs = params.toString();
  const path = isOpenOrderPath(pathname)
    ? "/what-if/open-orders"
    : isReturnsPath(pathname)
      ? "/what-if/returns"
      : isGlPath(pathname)
        ? "/what-if/gl"
        : isArPath(pathname)
          ? "/what-if/ar"
          : isApPath(pathname)
            ? "/what-if/ap"
            : isInventoryPath(pathname)
              ? "/what-if/inventory"
              : isOperationsPath(pathname)
                ? "/what-if/operations"
                : isPurchasingPath(pathname)
                  ? "/what-if/purchasing"
                  : "/what-if/invoice";
  return qs ? path + "?" + qs : path;
}

function isOpenOrderPath(pathname: string) {
  return pathname.startsWith("/what-if/open-orders") || pathname.startsWith("/open-order-dash");
}

function isReturnsPath(pathname: string) {
  return pathname.startsWith("/what-if/returns") || pathname.startsWith("/returns-dash");
}

function isGlPath(pathname: string) {
  return pathname.startsWith("/what-if/gl") || pathname.startsWith("/gl-dash");
}

function isArPath(pathname: string) {
  return pathname.startsWith("/what-if/ar");
}

function isApPath(pathname: string) {
  return pathname.startsWith("/what-if/ap");
}

function isInventoryPath(pathname: string) {
  return pathname.startsWith("/what-if/inventory") || pathname.startsWith("/inventory-dash");
}

function isOperationsPath(pathname: string) {
  return pathname.startsWith("/what-if/operations") || pathname.startsWith("/operations-dash");
}

function isPurchasingPath(pathname: string) {
  return pathname.startsWith("/what-if/purchasing") || pathname.startsWith("/purchasing-dash");
}

function realNumbersHref(pathname: string, searchParams: { toString(): string }) {
  let path = pathname;
  if (pathname.startsWith("/what-if/invoice")) {
    path = "/invoice-dash" + pathname.slice("/what-if/invoice".length);
  } else if (pathname.startsWith("/what-if/open-orders")) {
    path = "/open-order-dash" + pathname.slice("/what-if/open-orders".length);
  } else if (pathname.startsWith("/what-if/returns")) {
    path = "/returns-dash" + pathname.slice("/what-if/returns".length);
  } else if (pathname.startsWith("/what-if/gl")) {
    path = "/gl-dash" + pathname.slice("/what-if/gl".length);
  } else if (pathname.startsWith("/what-if/ar")) {
    path = "/ar-ap-dash" + pathname.slice("/what-if/ar".length);
  } else if (pathname.startsWith("/what-if/ap")) {
    const rest = pathname.slice("/what-if/ap".length);
    if (rest === "/open" || rest === "") path = "/ar-ap-dash/ap-open";
    else if (rest === "/payments") path = "/ar-ap-dash/ap-payments";
    else path = "/ar-ap-dash" + rest;
  } else if (pathname.startsWith("/what-if/inventory")) {
    path = "/inventory-dash" + pathname.slice("/what-if/inventory".length);
  } else if (pathname.startsWith("/what-if/operations")) {
    path = "/operations-dash" + pathname.slice("/what-if/operations".length);
  } else if (pathname.startsWith("/what-if/purchasing")) {
    path = "/purchasing-dash" + pathname.slice("/what-if/purchasing".length);
  }
  const params = new URLSearchParams(searchParams.toString());
  params.delete("whatIf");
  const qs = params.toString();
  return qs ? path + "?" + qs : path;
}
