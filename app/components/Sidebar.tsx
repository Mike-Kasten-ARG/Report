"use client";
// @ts-nocheck

import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useState, useCallback, useEffect, useMemo } from "react";
import AskMike from "./AskMike";
import SidebarAuth from "./SidebarAuth";
import { sidebarYears } from "../lib/years";
import { useSession } from "next-auth/react";

const dashboards: {
  name: string;
  icon: string;
  disabled?: boolean;
  path?: string;
  masterOnly?: boolean;
  subtabs: { name: string; path: string }[];
}[] = [
  { name: "Morning Briefing", icon: "☕", path: "/executive-overview", subtabs: [] },
  { name: "Briefing settings", icon: "⚙️", path: "/briefing", subtabs: [] },
  {
    name: "Invoice Dash",
    icon: "📄",
    subtabs: [
      { name: "Overview", path: "/invoice-dash/overview" },
      { name: "Detail", path: "/invoice-dash/detail" },
      { name: "Margin Report", path: "/invoice-dash/margin" },
      { name: "Trends", path: "/invoice-dash/trends" },
      { name: "Top Products/Customers", path: "/invoice-dash/top-products" },
      { name: "Bottom Products/Customers", path: "/invoice-dash/bottom-products" },
      { name: "State Breakdown", path: "/invoice-dash/state-breakdown" },
      { name: "Ship Via", path: "/invoice-dash/ship-via" },
    ],
  },
  {
    name: "Returns Dash",
    icon: "↩️",
    subtabs: [
      { name: "Overview", path: "/returns-dash/overview" },
      { name: "Lines", path: "/returns-dash/lines" },
      { name: "Customers", path: "/returns-dash/customers" },
      { name: "Products", path: "/returns-dash/products" },
    ],
  },
  { name: "GL Dash", icon: "📊", subtabs: [
      { name: "Overview", path: "/gl-dash/overview" },
      { name: "Cash Flow", path: "/gl-dash/cash-flow" },
      { name: "Budgets", path: "/gl-dash/budgets" },
      { name: "Raw Data", path: "/gl-dash/raw" },
      { name: "Financial Ratios", path: "/gl-dash/ratios" },
    ] },
  { name: "AR/AP Dash", icon: "💰", subtabs: [
      { name: "AR Open Invoices", path: "/ar-ap-dash/open" },
      { name: "AR Paid Invoices", path: "/ar-ap-dash/paid" },
      { name: "AP Open Invoices", path: "/ar-ap-dash/ap-open" },
      { name: "AP Payments", path: "/ar-ap-dash/ap-payments" },
    ] },
  {
    name: "Inventory Dash",
    icon: "📦",
    subtabs: [
      { name: "Overview", path: "/inventory-dash/overview" },
      { name: "Value", path: "/inventory-dash/value" },
      { name: "Inventory Shorts", path: "/inventory-dash/shorts" },
    ],
  },
  {
    name: "Operations Dash",
    icon: "🏭",
    subtabs: [
      { name: "Overview", path: "/operations-dash/overview" },
      { name: "Backorders", path: "/operations-dash/backorders" },
      { name: "Writers", path: "/operations-dash/writers" },
      { name: "Cycle Times", path: "/operations-dash/cycle-times" },
      { name: "Warehouse", path: "/operations-dash/warehouse" },
    ],
  },
  {
    name: "Purchasing Dash",
    icon: "🛒",
    subtabs: [
      { name: "Overview", path: "/purchasing-dash/overview" },
      { name: "Open POs", path: "/purchasing-dash/open-pos" },
      { name: "Receipts", path: "/purchasing-dash/receipts" },
      { name: "Vendors", path: "/purchasing-dash/vendors" },
      { name: "Late inbound", path: "/purchasing-dash/late-inbound" },
    ],
  },
  {
    name: "Open Order Dash",
    icon: "📋",
    subtabs: [
      { name: "Open Orders", path: "/open-order-dash/orders" },
      { name: "Open Quotes", path: "/open-order-dash/quotes" },
      { name: "Customer Breakdown", path: "/open-order-dash/customer-breakdown" },
    ],
  },
  {
    name: "Executive Scorecards",
    icon: "🏆",
    subtabs: [
      { name: "Customer Scorecard", path: "/executive-scorecards/customer" },
      { name: "Vendor Scorecard", path: "/executive-scorecards/vendor" },
      { name: "Sales Scorecard", path: "/executive-scorecards/sales" },
    ],
  },
  {
    name: "Executive Scorecard Sliders",
    icon: "📈",
    subtabs: [
      { name: "Customer Scorecard Slider", path: "/executive-scorecard-sliders/customer" },
      { name: "Vendor Scorecard Slider", path: "/executive-scorecard-sliders/vendor" },
      { name: "Sales Scorecard Slider", path: "/executive-scorecard-sliders/sales" },
    ],
  },
  {
    name: "Master Settings",
    icon: "🛡️",
    masterOnly: true,
    subtabs: [
      { name: "User Master", path: "/master-settings/users" },
      { name: "Audit Trail", path: "/master-settings/audit" },
    ],
  },
];

function expandedFromPath(pathname: string) {
  if (pathname.startsWith("/master-settings")) return "Master Settings";
  if (pathname.startsWith("/briefing")) return "Briefing settings";
  if (pathname.startsWith("/executive-overview")) return "Morning Briefing";
  if (pathname.startsWith("/executive-scorecard-sliders")) return "Executive Scorecard Sliders";
  if (pathname.startsWith("/executive-scorecards")) return "Executive Scorecards";
  if (pathname.startsWith("/open-order-dash")) return "Open Order Dash";
  if (pathname.startsWith("/ar-ap-dash")) return "AR/AP Dash";
  if (pathname.startsWith("/gl-dash")) return "GL Dash";
  if (pathname.startsWith("/inventory-dash")) return "Inventory Dash";
  if (pathname.startsWith("/operations-dash")) return "Operations Dash";
  if (pathname.startsWith("/purchasing-dash")) return "Purchasing Dash";
  if (pathname.startsWith("/returns-dash")) return "Returns Dash";
  return "Invoice Dash";
}

export default function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data: session } = useSession();
  const isMaster = !!(session && session.user && session.user.isMaster);
  const [expanded, setExpanded] = useState<string | null>(expandedFromPath(pathname));
  const [collapsed, setCollapsed] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [salesmen, setSalesmen] = useState<string[]>([]);
  const [branches, setBranches] = useState<string[]>([]);

  const selectedYear = searchParams.get("year") || "all";
  const selectedMonth = searchParams.get("month") || "all";
  const selectedSalesman = searchParams.get("salesman") || "all";
  const selectedBranch = searchParams.get("branch") || "all";
  const yearOptions = useMemo(() => sidebarYears(), []);

  const updateFilter = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value === "all") {
        params.delete(key);
      } else {
        params.set(key, value);
      }
      const qs = params.toString();
      router.replace(`${pathname}${qs ? "?" + qs : ""}`);
    },
    [searchParams, pathname, router]
  );

  const buildHref = useCallback(
    (path: string) => {
      const params = new URLSearchParams();
      if (selectedYear !== "all") params.set("year", selectedYear);
      if (selectedMonth !== "all") params.set("month", selectedMonth);
      if (selectedSalesman !== "all") params.set("salesman", selectedSalesman);
      if (selectedBranch !== "all") params.set("branch", selectedBranch);
      const qs = params.toString();
      return qs ? `${path}?${qs}` : path;
    },
    [selectedYear, selectedMonth, selectedSalesman, selectedBranch]
  );

  useEffect(() => {
    setExpanded(expandedFromPath(pathname));
  }, [pathname]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedYear !== "all") params.set("year", selectedYear);
    if (selectedMonth !== "all") params.set("month", selectedMonth);
    const qs = params.toString();
    fetch(`/api/filters${qs ? `?${qs}` : ""}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) return;
        setSalesmen(Array.isArray(d.salesmen) ? d.salesmen : []);
        setBranches(Array.isArray(d.branches) ? d.branches : []);
      })
      .catch(() => {});
  }, [selectedYear, selectedMonth]);

  return (
    <>
    <aside className={`fixed top-0 left-0 h-full bg-m-dark border-r border-m-border flex flex-col transition-all duration-300 ${collapsed ? "w-16" : "w-64"} z-50`}>
      <div className="p-4 border-b border-m-border">
        <div className="flex items-center justify-between mb-3">
          {!collapsed && <h1 className="text-xl font-bold text-[#c2185b]">MCubed BI</h1>}
          <button onClick={() => setCollapsed(!collapsed)} className="text-m-text hover:text-white p-1 ml-auto">
            {collapsed ? "→" : "←"}
          </button>
        </div>
        <button
          onClick={() => setAskOpen(true)}
          className="w-full px-3 py-2 rounded bg-[#c2185b] text-white text-sm font-medium hover:opacity-90"
          title="Ask Mike"
        >
          {collapsed ? "AI" : "Ask Mike"}
        </button>
      </div>
      <nav className="flex-1 min-h-0 overflow-y-auto py-2">
        {dashboards.filter((dash) => !dash.masterOnly || isMaster).map((dash) => (
          <div key={dash.name}>
            {dash.path && !dash.subtabs.length ? (
              <Link
                href={dash.disabled ? pathname : buildHref(dash.path)}
                className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
                  dash.disabled
                    ? "text-m-text cursor-not-allowed opacity-50"
                    : pathname.startsWith(dash.path)
                    ? "text-white bg-m-card"
                    : "text-m-text hover:text-white hover:bg-m-card/50"
                }`}
              >
                <span className="text-lg">{dash.icon}</span>
                {!collapsed && (
                  <>
                    <span className="flex-1 text-left">{dash.name}</span>
                    {dash.disabled ? <span className="text-xs text-m-text">Soon</span> : null}
                  </>
                )}
              </Link>
            ) : (
            <button
              onClick={() => !dash.disabled && setExpanded(expanded === dash.name ? null : dash.name)}
              className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
                dash.disabled
                  ? "text-m-text cursor-not-allowed opacity-50"
                  : expanded === dash.name
                  ? "text-white bg-m-card"
                  : "text-m-text hover:text-white hover:bg-m-card/50"
              }`}
            >
              <span className="text-lg">{dash.icon}</span>
              {!collapsed && (
                <>
                  <span className="flex-1 text-left">{dash.name}</span>
                  {dash.disabled && <span className="text-xs text-m-text">Soon</span>}
                  {!dash.disabled && <span className="text-m-text">{expanded === dash.name ? "▾" : "▸"}</span>}
                </>
              )}
            </button>
            )}
            {!collapsed && expanded === dash.name && dash.subtabs.length > 0 && (
              <div className="bg-m-dark/50">
                {dash.subtabs.map((tab) => (
                  <Link
                    key={tab.path}
                    href={buildHref(tab.path)}
                    className={`block px-12 py-2 text-sm transition-colors ${
                      pathname === tab.path || pathname.startsWith(tab.path + "/")
                        ? "text-[#c2185b] font-medium"
                        : "text-m-text hover:text-white"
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
      {!collapsed && (
        <div className="p-4 border-t border-m-border shrink-0 max-h-[42vh] overflow-y-auto">
          <p className="text-xs text-m-text-muted mb-2 font-medium uppercase tracking-wide">Filters</p>
          <select
            value={selectedYear}
            onChange={(e) => updateFilter("year", e.target.value)}
            className="w-full bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text mb-2 focus:outline-none focus:border-[#c2185b]"
          >
            <option value="all">Last 3 years</option>
            {selectedYear !== "all" && !yearOptions.includes(Number(selectedYear)) && (
              <option value={selectedYear}>{selectedYear}</option>
            )}
            {yearOptions.map((year) => (
              <option key={year} value={String(year)}>
                {year}
              </option>
            ))}
          </select>
          <select
            value={selectedMonth}
            onChange={(e) => updateFilter("month", e.target.value)}
            className="w-full bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text mb-2 focus:outline-none focus:border-[#c2185b]"
          >
            <option value="all">All Months</option>
            <option value="1">January</option>
            <option value="2">February</option>
            <option value="3">March</option>
            <option value="4">April</option>
            <option value="5">May</option>
            <option value="6">June</option>
            <option value="7">July</option>
            <option value="8">August</option>
            <option value="9">September</option>
            <option value="10">October</option>
            <option value="11">November</option>
            <option value="12">December</option>
          </select>
          <select
            value={selectedSalesman}
            onChange={(e) => updateFilter("salesman", e.target.value)}
            className="w-full bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text mb-2 focus:outline-none focus:border-[#c2185b]"
            title="Salesman"
          >
            <option value="all">All Salesmen</option>
            {selectedSalesman !== "all" && !salesmen.includes(selectedSalesman) && (
              <option value={selectedSalesman}>{selectedSalesman}</option>
            )}
            {salesmen.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={selectedBranch}
            onChange={(e) => updateFilter("branch", e.target.value)}
            className="w-full bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-[#c2185b]"
            title="Branch"
          >
            <option value="all">All Branches</option>
            {selectedBranch !== "all" && !branches.includes(selectedBranch) && (
              <option value={selectedBranch}>{selectedBranch}</option>
            )}
            {branches.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      <SidebarAuth collapsed={collapsed} />
    </aside>
    <AskMike
      open={askOpen}
      onClose={() => setAskOpen(false)}
      year={selectedYear}
      month={selectedMonth}
      salesman={selectedSalesman}
      branch={selectedBranch}
    />
    </>
  );
}
