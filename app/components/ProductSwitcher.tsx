"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useId, useRef, useState } from "react";
import BrandMark from "./BrandMark";
import { productSwitcherRootClass } from "../lib/productSwitcherChrome";
import { productFromPath, productsForSession, sessionIsMaster } from "../lib/products";

type ProductSwitcherProps = {
  variant?: "stacked" | "inline";
  collapsed?: boolean;
  className?: string;
  /** Use the icon mark instead of the wide BI wordmark (header next to Demo). */
  compactMark?: boolean;
  /** Optional override. Defaults to session.user.isMaster / is_master. */
  isMaster?: boolean;
};

export default function ProductSwitcher({
  variant = "stacked",
  collapsed = false,
  className = "",
  compactMark = false,
  isMaster: isMasterProp,
}: ProductSwitcherProps) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { data: session } = useSession();
  const isMaster =
    typeof isMasterProp === "boolean"
      ? isMasterProp
      : sessionIsMaster(session && session.user);
  const current = productFromPath(pathname);
  const items = productsForSession({
    isMaster: isMaster,
    allowedProducts:
      session && session.user && Array.isArray(session.user.allowedProducts)
        ? session.user.allowedProducts
        : null,
  });
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const showName = variant === "inline" || !collapsed;

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const root = rootRef.current;
      if (!root) return;
      if (event.target instanceof Node && !root.contains(event.target)) {
        setOpen(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return function () {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const useWordmark = showName && current.id === "bi" && !compactMark;
  const markSize = useWordmark
    ? variant === "inline"
      ? "sm"
      : "md"
    : variant === "inline"
      ? "md"
      : "lg";

  return (
    <div
      ref={rootRef}
      className={productSwitcherRootClass(className, open)}
      data-testid="product-switcher"
    >
      <button
        type="button"
        data-testid="product-switcher-trigger"
        className={
          variant === "stacked"
            ? `flex min-w-0 w-full overflow-hidden ${
                !showName
                  ? "items-center justify-center"
                  : useWordmark
                    ? "items-center gap-1.5 p-1"
                    : "flex-col items-start gap-2 p-1"
              } rounded-lg text-left hover:bg-m-card/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/60`
            : "flex min-h-11 min-w-0 items-center gap-2 overflow-hidden rounded-lg py-1 pr-1.5 text-left hover:bg-m-card/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/60"
        }
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={"Switch product, current " + current.label}
        onClick={function () {
          setOpen(function (next) {
            return !next;
          });
        }}
      >
        <span
          className={
            variant === "stacked" && !showName
              ? "inline-flex h-10 w-10 shrink-0 items-center justify-center"
              : "inline-flex shrink-0 items-center justify-center"
          }
        >
          <BrandMark
            variant={useWordmark ? "wordmark" : "icon"}
            size={markSize}
            className={variant === "stacked" && useWordmark ? "max-w-[7.25rem]" : ""}
          />
        </span>
        {showName ? (
          <span className="flex min-w-0 items-center gap-1">
            {useWordmark ? (
              <span className="sr-only">{current.label}</span>
            ) : (
              <span
                className={
                  variant === "inline"
                    ? "truncate font-semibold tracking-tight text-white"
                    : "truncate text-[16px] font-semibold leading-none tracking-tight text-white"
                }
              >
                {current.label}
              </span>
            )}
            <span aria-hidden="true" className="shrink-0 text-xs text-m-text-muted">
              {open ? "▴" : "▾"}
            </span>
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Products"
          data-testid="product-switcher-menu"
          className="absolute left-0 top-full z-[90] mt-1 w-56 overflow-visible rounded-xl border border-m-border bg-m-card py-1 shadow-lg shadow-black/30"
          onPointerDown={function (event) {
            event.stopPropagation();
          }}
        >
          {items.map(function (product) {
            const active = product.id === current.id;
            return (
              <Link
                key={product.id}
                href={product.href}
                role="menuitem"
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center justify-between gap-2 px-3 py-2 text-sm ${
                  active ? "bg-m-dark/70 text-white" : "text-m-text hover:bg-m-dark hover:text-white"
                }`}
                onClick={function (event) {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                    setOpen(false);
                    return;
                  }
                  event.preventDefault();
                  setOpen(false);
                  router.push(product.href);
                }}
              >
                <span className="min-w-0">
                  <span className="block font-medium">{product.label}</span>
                  <span className="block text-xs text-m-text-muted">{product.description}</span>
                </span>
                {active ? (
                  <span className="shrink-0 text-xs text-m-accent" aria-hidden="true">
                    ●
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
