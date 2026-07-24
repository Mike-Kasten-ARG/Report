"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const dashboards = [
  {
    name: "Invoice Dash",
    icon: "📄",
    subtabs: [
      { name: "Overview", path: "/invoice-dash/overview" },
      { name: "Detail", path: "/invoice-dash/detail" },
      { name: "Trends", path: "/invoice-dash/trends" },
      { name: "Top Products", path: "/invoice-dash/top-products" },
      { name: "Bottom Products", path: "/invoice-dash/bottom-products" },
      { name: "State Breakdown", path: "/invoice-dash/state-breakdown" },
      { name: "Ship Via", path: "/invoice-dash/ship-via" },
      { name: "Aging", path: "/invoice-dash/aging" },
    ],
  },
  { name: "GL Dash", icon: "📊", subtabs: [], disabled: true },
  { name: "AR/AP Dash", icon: "💰", subtabs: [], disabled: true },
  { name: "Inventory Dash", icon: "📦", subtabs: [], disabled: true },
  { name: "Warehouse Dash", icon: "🏭", subtabs: [], disabled: true },
  { name: "Open Order Dash", icon: "📋", subtabs: [], disabled: true },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState<string | null>("Invoice Dash");
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside className={`fixed top-0 left-0 h-full bg-m-sidebar border-r border-m-border flex flex-col transition-all duration-300 ${collapsed ? "w-16" : "w-64"} z-50`}>
      <div className="p-4 border-b border-m-border flex items-center justify-between">
        {!collapsed && <h1 className="text-xl font-bold text-m-accent">MCubed BI</h1>}
        <button onClick={() => setCollapsed(!collapsed)} className="text-m-text-muted hover:text-white p-1">
          {collapsed ? "→" : "←"}
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto py-2">
        {dashboards.map((dash) => (
          <div key={dash.name}>
            <button
              onClick={() => !dash.disabled && setExpanded(expanded === dash.name ? null : dash.name)}
              className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
                dash.disabled
                  ? "text-m-text-muted cursor-not-allowed opacity-50"
                  : expanded === dash.name
                  ? "text-white bg-m-card"
                  : "text-m-text hover:text-white hover:bg-m-card/50"
              }`}
            >
              <span className="text-lg">{dash.icon}</span>
              {!collapsed && (
                <>
                  <span className="flex-1 text-left">{dash.name}</span>
                  {dash.disabled && <span className="text-xs text-m-text-muted">Soon</span>}
                  {!dash.disabled && <span className="text-m-text-muted">{expanded === dash.name ? "▾" : "▸"}</span>}
                </>
              )}
            </button>
            {!collapsed && expanded === dash.name && dash.subtabs.length > 0 && (
              <div className="bg-m-dark/50">
                {dash.subtabs.map((tab) => (
                  <Link
                    key={tab.path}
                    href={tab.path}
                    className={`block px-12 py-2 text-sm transition-colors ${
                      pathname === tab.path
                        ? "text-m-accent font-medium"
                        : "text-m-text-muted hover:text-white"
                    }`}
                  >
                    {tab.name}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      <div className="p-4 border-t border-m-border">
        {!collapsed && <p className="text-xs text-m-text-muted">MCubed BI v1.0</p>}
      </div>
    </aside>
  );
}