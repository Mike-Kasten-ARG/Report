"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { COLLECTIONS_NAV, collectionsNavActive } from "../lib/collections/routes";
import CollectionsAskMikeHost, {
  CollectionsAskMikeButton,
  CollectionsAskMikeMobileButton,
} from "./CollectionsAskMikeHost";
import { DemoChromeCluster } from "./DemoModeControls";
import ProductSwitcher from "./ProductSwitcher";
import SidebarAuth from "./SidebarAuth";

export default function CollectionsShell() {
  const pathname = usePathname() || "";
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return function () {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  const showLabels = !collapsed || mobileOpen;

  return (
    <>
      <header
        className="lg:hidden fixed top-0 inset-x-0 z-40 overflow-visible border-b border-m-border bg-m-sidebar/95 backdrop-blur-md"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="h-14 px-2 flex items-center gap-2">
          <button
            type="button"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-white hover:bg-m-card/70"
            aria-expanded={mobileOpen}
            aria-controls="collections-sidebar"
            onClick={function () {
              setMobileOpen(true);
            }}
          >
            <span className="sr-only">Open navigation</span>
            <span aria-hidden="true" className="text-xl leading-none">
              ☰
            </span>
          </button>
          <ProductSwitcher variant="inline" className="relative z-0 min-w-0 flex-1" />
          <DemoChromeCluster compact />
          <CollectionsAskMikeMobileButton />
        </div>
      </header>
      {mobileOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          aria-label="Close navigation"
          onClick={function () {
            setMobileOpen(false);
          }}
        />
      ) : null}
      <aside
        id="collections-sidebar"
        className={`fixed top-0 left-0 z-50 flex h-dvh max-h-dvh w-72 max-w-[85vw] flex-col border-r border-m-border bg-m-sidebar transition-transform duration-300 lg:transition-all ${
          collapsed ? "lg:w-16 lg:max-w-none" : "lg:w-64 lg:max-w-none"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0`}
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        <div className={`${showLabels ? "p-4" : "px-2 py-3"} relative z-10 overflow-visible border-b border-m-border`}>
          <div className="mb-1 flex flex-col gap-2">
            <div className={`flex ${showLabels ? "items-start gap-2.5" : "flex-col items-center gap-2"}`}>
              <ProductSwitcher
                variant="stacked"
                collapsed={!showLabels}
                className={showLabels ? "min-w-0 flex-1" : ""}
              />
              <button
                type="button"
                onClick={function () {
                  setCollapsed(!collapsed);
                }}
                className={`hidden lg:inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-m-text-muted hover:bg-m-card hover:text-white ${collapsed ? "" : "ml-auto"}`}
                title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {collapsed ? "→" : "←"}
              </button>
              <button
                type="button"
                onClick={function () {
                  setMobileOpen(false);
                }}
                className="ml-auto h-11 px-3 rounded-lg border border-m-border text-sm text-white lg:hidden"
              >
                Close
              </button>
            </div>
            {showLabels ? <DemoChromeCluster compact layout="rail" /> : null}
          </div>
          <div className="mt-3">
            <CollectionsAskMikeButton showLabels={showLabels} />
          </div>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto py-2" aria-label="Collections">
          {COLLECTIONS_NAV.map(function (item) {
            const active = collectionsNavActive(pathname, item.path);
            return (
              <Link
                key={item.id}
                href={item.path}
                title={item.name}
                className={`flex min-h-11 items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
                  active ? "bg-m-card text-white" : "text-m-text hover:bg-m-card/50 hover:text-white"
                }`}
              >
                <span className="text-lg" aria-hidden="true">
                  {item.icon}
                </span>
                {showLabels ? <span className="flex-1 text-left">{item.name}</span> : null}
              </Link>
            );
          })}
        </nav>
        <SidebarAuth collapsed={!showLabels} />
      </aside>
      <CollectionsAskMikeHost
        onOpenChange={function (open) {
          if (open) setMobileOpen(false);
        }}
      />
    </>
  );
}
