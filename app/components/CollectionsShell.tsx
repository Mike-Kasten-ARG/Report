"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { COLLECTIONS_NAV, collectionsNavActive } from "../lib/collections/routes";
import CollectionsAskMikeHost, {
  CollectionsAskMikeButton,
  CollectionsAskMikeMobileButton,
} from "./CollectionsAskMikeHost";
import AskMikeAdminEntry from "./admin/AskMikeAdminEntry";
import { DemoChromeCluster, DemoSidebarSlot } from "./DemoModeControls";
import ProductSwitcher from "./ProductSwitcher";
import SidebarAuth from "./SidebarAuth";
import Icon from "./icons/Icon";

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
        <div className="flex h-14 min-w-0 items-center gap-1 px-2">
          <button
            type="button"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-m-text hover:bg-m-card/70"
            aria-expanded={mobileOpen}
            aria-controls="collections-sidebar"
            onClick={function () {
              setMobileOpen(true);
            }}
          >
            <span className="sr-only">Open navigation</span>
            <Icon name="menu" size={20} />
          </button>
          <ProductSwitcher
            variant="inline"
            compactMark
            className="flex min-w-0 flex-1 max-w-[9rem] sm:max-w-[11rem]"
          />
          <AskMikeAdminEntry variant="chip" className="shrink-0" />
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
          <div className={`flex mb-1 ${showLabels ? "items-center gap-2" : "flex-col items-center gap-2"}`}>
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
              className={`hidden lg:inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-m-text-muted hover:bg-m-card hover:text-m-text ${collapsed ? "" : "ml-auto"}`}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              <Icon name={collapsed ? "chevron-right" : "chevron-left"} size={20} />
            </button>
            <button
              type="button"
              onClick={function () {
                setMobileOpen(false);
              }}
              className="ml-auto h-11 px-3 rounded-lg border border-m-border text-sm text-m-text lg:hidden"
            >
              Close
            </button>
          </div>
          <DemoSidebarSlot collapsed={!showLabels} />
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
                  active ? "bg-m-card text-m-text" : "text-m-text hover:bg-m-card/50 hover:text-m-text"
                }`}
              >
                <span className="icon-well icon-well-nav" aria-hidden="true">
                  <Icon name={item.icon} size={20} />
                </span>
                {showLabels ? <span className="flex-1 text-left">{item.name}</span> : null}
              </Link>
            );
          })}
          <div className="px-2 pt-1">
            <AskMikeAdminEntry variant="nav" collapsed={!showLabels} />
          </div>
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
