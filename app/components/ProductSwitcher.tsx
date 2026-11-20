"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useId, useRef, useState } from "react";
import BrandMark from "./BrandMark";
import Icon from "./icons/Icon";
import { productSwitcherRootClass } from "../lib/productSwitcherChrome";
import { productFromPath, productsForSession, sessionIsMaster } from "../lib/products";

type ProductSwitcherProps = {
  variant?: "stacked" | "inline";
  collapsed?: boolean;
  className?: string;
  /** Use the icon mark instead of the wide BI wordmark (header next to Demo). */
  compactMark?: boolean;
  /** Drop the mark so the product name keeps the 360/390 header pixels. */
  hideMark?: boolean;
  /** Optional override. Defaults to session.user.isMaster / is_master. */
  isMaster?: boolean;
};

export default function ProductSwitcher({
  variant = "stacked",
  collapsed = false,
  className = "",
  compactMark = false,
  hideMark = false,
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
    forceDemo: !!(session && session.user && session.user.forceDemo),
    username: session && session.user ? session.user.username : null,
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

  const markSize = compactMark || variant === "inline" ? "sm" : "md";

  return (
    <div
      ref={rootRef}
      className={productSwitcherRootClass(className, open)}
      data-testid="product-switcher"
      data-product-ids={items
        .map(function (product) {
          return product.id;
        })
        .join(",")}
    >
      <button
        type="button"
        data-testid="product-switcher-trigger"
        className={
          variant === "stacked"
            ? `flex min-w-0 w-full max-w-full overflow-hidden ${
                !showName
                  ? "items-center justify-center"
                  : "items-center gap-2 p-1"
              } rounded-lg text-left hover:bg-m-card/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/60`
            : "flex min-h-11 w-full max-w-full min-w-0 items-center gap-1 overflow-hidden rounded-lg py-1 pr-1 text-left hover:bg-m-card/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/60"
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
        {hideMark ? null : (
          <span
            className={
              variant === "stacked" && !showName
                ? "inline-flex h-10 w-10 shrink-0 items-center justify-center"
                : "inline-flex shrink-0 items-center justify-center"
            }
          >
            <BrandMark variant="sidebar" size={markSize} alt="" />
          </span>
        )}
        {showName ? (
          <span className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
            <span
              className={
                variant === "inline"
                  ? "min-w-0 flex-1 overflow-hidden truncate text-ellipsis font-semibold tracking-tight text-m-text"
                  : "min-w-0 flex-1 overflow-hidden truncate text-ellipsis text-[16px] font-semibold leading-none tracking-tight text-m-text"
              }
            >
              {current.label}
            </span>
            <Icon
              name={open ? "chevron-up" : "chevron-down"}
              size={16}
              className="shrink-0 text-commentary"
            />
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
                  active ? "bg-m-dark/70 text-m-text" : "text-m-text hover:bg-m-dark hover:text-m-text"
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
