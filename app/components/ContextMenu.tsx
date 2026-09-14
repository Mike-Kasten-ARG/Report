"use client";

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { buildDrilldownHref, type DrilldownQuery } from "../lib/drilldown";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";

interface MenuItem {
  label: string;
  onClick: () => void;
}

export function ContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({
      x: Math.min(x, window.innerWidth - width - 8),
      y: Math.min(y, window.innerHeight - height - 8),
    });
  }, [x, y]);

  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const timer = window.setTimeout(() => {
      window.addEventListener("click", close);
      window.addEventListener("scroll", close, true);
    }, 0);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={ref}
      role="menu"
      className="fixed z-[200] min-w-[180px] rounded-md border border-m-border bg-m-card py-1 shadow-xl"
      style={{ left: pos.x, top: pos.y }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item) => (
        <button
          key={item.label}
          role="menuitem"
          className="block w-full px-3 py-2 text-left text-sm text-white hover:bg-m-accent"
          onClick={() => {
            item.onClick();
            onClose();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>,
    document.body
  );
}

export function useDrillMenu() {
  const { year, month } = useInvoiceQuery();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [menu, setMenu] = useState<{ x: number; y: number; query: DrilldownQuery } | null>(null);

  const onContextMenu = (e: MouseEvent, query: DrilldownQuery) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, query });
  };

  const currentUrl = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
  const href = menu
    ? buildDrilldownHref({
        ...menu.query,
        year: menu.query.year ?? year,
        month: menu.query.month ?? month,
        from: menu.query.from ?? currentUrl,
      })
    : "";

  const menuNode = menu ? (
    <ContextMenu
      x={menu.x}
      y={menu.y}
      onClose={() => setMenu(null)}
      items={[
        { label: "View raw data", onClick: () => router.push(href) },
        {
          label: "Open in new tab",
          onClick: () => window.open(href, "_blank", "noopener,noreferrer"),
        },
      ]}
    />
  ) : null;

  return { onContextMenu, menuNode };
}
