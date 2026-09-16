"use client";
// @ts-nocheck

import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useState, useCallback, useEffect, useMemo } from "react";
import AskMike from "./AskMike";
import SidebarAuth from "./SidebarAuth";
import { FilterMultiSelect } from "./OpenOrderControls";
import { parseDimensionFilters, setCsvParam } from "../lib/dimensionFilters";
import { sidebarYears } from "../lib/years";
import { useSession } from "next-auth/react";
import { ASK_MIKE_TAB_ID, canAccessTab, expandedSectionName, NAV_SECTIONS } from "../lib/nav/tabs";

const dashboards = NAV_SECTIONS;

function expandedFromPath(pathname: string) {
  return expandedSectionName(pathname);
}

export default function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data: session } = useSession();
  const isMaster = !!(session && session.user && session.user.isMaster);
  const allowedTabs = session && session.user ? session.user.allowedTabs : null;
  const tabAccess = { isMaster: isMaster, allowedTabs: allowedTabs };
  const canAskMike = canAccessTab(tabAccess, ASK_MIKE_TAB_ID);
  const visibleDashboards = dashboards.filter(function (dash) {
    return canAccessTab(tabAccess, dash.id);
  });
  const [expanded, setExpanded] = useState<string | null>(expandedFromPath(pathname));
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [askPending, setAskPending] = useState("");
  const [askPendingPredict, setAskPendingPredict] = useState(false);
  const [salesmen, setSalesmen] = useState<string[]>([]);
  const [branches, setBranches] = useState<string[]>([]);
  const [productLineOptions, setProductLineOptions] = useState<string[]>([]);
  const [priceGroupOptions, setPriceGroupOptions] = useState<string[]>([]);

  const selectedYear = searchParams.get("year") || "all";
  const selectedMonth = searchParams.get("month") || "all";
  const selectedSalesman = searchParams.get("salesman") || "all";
  const selectedBranch = searchParams.get("branch") || "all";
  const dimFilters = parseDimensionFilters(searchParams);
  const selectedProductLines = dimFilters.productLines;
  const selectedPriceGroups = dimFilters.priceGroups;
  const selectedCustomer = searchParams.get("customer") || "";
  const selectedVendor = searchParams.get("vendor") || "";
  const selectedProduct = searchParams.get("product") || searchParams.get("prod") || "";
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

  const updateList = useCallback(
    (key: string, values: string[]) => {
      const params = new URLSearchParams(searchParams.toString());
      setCsvParam(params, key, values);
      if (key === "productLine") params.delete("line");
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
      if (selectedSalesman !== "all" && path !== "/mikes-360/salesman") params.set("salesman", selectedSalesman);
      if (selectedBranch !== "all") params.set("branch", selectedBranch);
      if (selectedProductLines.length) params.set("productLine", selectedProductLines.join(","));
      if (selectedPriceGroups.length) params.set("priceGroup", selectedPriceGroups.join(","));
      const qs = params.toString();
      return qs ? `${path}?${qs}` : path;
    },
    [selectedYear, selectedMonth, selectedSalesman, selectedBranch, selectedProductLines, selectedPriceGroups]
  );

  useEffect(() => {
    setExpanded(expandedFromPath(pathname));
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

  useEffect(() => {
    function onAsk(event: Event) {
      const detail = (event as CustomEvent).detail || {};
      setAskPending(String(detail.question || "").trim());
      setAskPendingPredict(detail.predict === true);
      setAskOpen(true);
    }
    window.addEventListener("mcubed:ask-mike", onAsk);
    return () => window.removeEventListener("mcubed:ask-mike", onAsk);
  }, []);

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
        setProductLineOptions(Array.isArray(d.productLines) ? d.productLines : []);
        setPriceGroupOptions(Array.isArray(d.priceGroups) ? d.priceGroups : []);
      })
      .catch(() => {});
  }, [selectedYear, selectedMonth]);

  return (
    <>
    <header
      className="lg:hidden fixed top-0 inset-x-0 z-40 border-b border-m-border bg-m-sidebar/95 backdrop-blur-md"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <div className="h-14 px-2 flex items-center gap-2">
        <button
          type="button"
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-white hover:bg-m-card/70"
          aria-expanded={mobileOpen}
          aria-controls="app-sidebar"
          onClick={() => setMobileOpen(true)}
        >
          <span className="sr-only">Open navigation</span>
          <span aria-hidden="true" className="text-xl leading-none">☰</span>
        </button>
        <Link href="/" className="flex items-center gap-2 min-w-0" aria-label="MCubed BI">
          <img
            src="/mcubed-bi-logo.png"
            alt=""
            width={32}
            height={32}
            className="h-8 w-8 object-contain"
          />
          <span className="font-semibold tracking-tight text-white truncate">MCubed BI</span>
        </Link>
        {canAskMike ? (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setAskOpen(true);
            }}
            className="ml-auto h-11 px-3 rounded-lg bg-m-accent text-m-on-accent text-sm font-semibold"
          >
            Ask Mike
          </button>
        ) : null}
      </div>
    </header>
    {mobileOpen ? (
      <button
        type="button"
        className="fixed inset-0 z-40 bg-black/50 lg:hidden"
        aria-label="Close navigation"
        onClick={() => setMobileOpen(false)}
      />
    ) : null}
    <aside
      id="app-sidebar"
      className={`fixed top-0 left-0 h-dvh max-h-dvh bg-m-sidebar border-r border-m-border flex flex-col transition-transform duration-300 lg:transition-all z-50 w-72 max-w-[85vw] ${
        collapsed ? "lg:w-16 lg:max-w-none" : "lg:w-64 lg:max-w-none"
      } ${mobileOpen ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0`}
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <div className={`${showLabels ? "p-4" : "px-2 py-3"} border-b border-m-border`}>
        <div className={`flex mb-3 ${showLabels ? "items-center gap-2.5" : "flex-col items-center gap-2"}`}>
          <Link href="/" className="flex items-center gap-2.5 min-w-0" aria-label="MCubed BI">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center">
              <img
                src="/mcubed-bi-logo.png"
                alt=""
                width={36}
                height={36}
                className="h-9 w-9 object-contain"
              />
            </span>
            {showLabels ? (
              <h1 className="text-[16px] font-semibold tracking-tight text-white leading-none truncate">
                MCubed BI
              </h1>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className={`hidden lg:inline-flex h-11 w-11 items-center justify-center rounded-lg text-m-text-muted hover:bg-m-card hover:text-white ${collapsed ? "" : "ml-auto"}`}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? "→" : "←"}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden ml-auto h-11 px-3 rounded-lg border border-m-border text-sm text-white"
          >
            Close
          </button>
        </div>
        {canAskMike ? (
        <button
          onClick={() => {
            setMobileOpen(false);
            setAskOpen(true);
          }}
          className="w-full min-h-11 px-3 py-2 rounded-lg bg-m-accent text-m-on-accent text-sm font-semibold hover:opacity-90"
          title="Ask Mike"
        >
          {showLabels ? "Ask Mike" : "AI"}
        </button>
        ) : null}
      </div>
      <nav className="flex-1 min-h-0 overflow-y-auto px-2 py-2">
        <Link
          href="/"
          aria-current={pathname === "/" ? "page" : undefined}
          className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-colors min-h-11 rounded-lg ${
            pathname === "/"
              ? "text-white bg-m-card"
              : "text-m-text hover:text-white hover:bg-m-card/50"
          }`}
        >
          <span className="text-lg">⌂</span>
          {showLabels ? <span className="flex-1 text-left">Home</span> : null}
        </Link>
        {visibleDashboards.map((dash) => (
          <div key={dash.id} className="mb-0.5">
            {dash.path && !dash.subtabs.length ? (
              <Link
                href={dash.disabled ? pathname : buildHref(dash.path)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-colors min-h-11 rounded-lg ${
                  dash.disabled
                    ? "text-m-text cursor-not-allowed opacity-50"
                    : pathname.startsWith(dash.path)
                    ? "text-white bg-m-card"
                    : "text-m-text hover:text-white hover:bg-m-card/50"
                }`}
              >
                <span className="text-lg">{dash.icon}</span>
                {showLabels && (
                  <>
                    <span className="flex-1 text-left">{dash.name}</span>
                    {dash.disabled ? <span className="text-xs text-m-text-muted">Soon</span> : null}
                  </>
                )}
              </Link>
            ) : (
            <button
              onClick={() => !dash.disabled && setExpanded(expanded === dash.name ? null : dash.name)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-colors min-h-11 rounded-lg ${
                dash.disabled
                  ? "text-m-text cursor-not-allowed opacity-50"
                  : expanded === dash.name
                  ? "text-white bg-m-card"
                  : "text-m-text hover:text-white hover:bg-m-card/50"
              }`}
            >
              <span className="text-lg">{dash.icon}</span>
              {showLabels && (
                <>
                  <span className="flex-1 text-left">{dash.name}</span>
                  {dash.disabled && <span className="text-xs text-m-text-muted">Soon</span>}
                  {!dash.disabled && <span className="text-m-text-muted">{expanded === dash.name ? "▾" : "▸"}</span>}
                </>
              )}
            </button>
            )}
            {showLabels && expanded === dash.name && dash.subtabs.length > 0 && (
              <div className="mt-0.5 mb-1 space-y-0.5">
                {dash.subtabs.map((tab) => (
                  <Link
                    key={tab.path}
                    href={buildHref(tab.path)}
                    className={`block rounded-lg px-3 py-2.5 pl-11 text-sm transition-colors min-h-11 ${
                      pathname === tab.path || pathname.startsWith(tab.path + "/")
                        ? "bg-m-accent/10 text-m-accent font-medium"
                        : "text-m-text hover:text-white hover:bg-m-card/40"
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
      {showLabels && (
        <div className="p-4 border-t border-m-border shrink-0 max-h-[42vh] overflow-y-auto">
          <p className="text-[11px] text-m-text-muted mb-2 font-semibold uppercase tracking-wider">Filters</p>
          <select
            value={selectedYear}
            onChange={(e) => updateFilter("year", e.target.value)}
            className="ui-input mb-2"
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
            className="ui-input mb-2"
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
            className="ui-input mb-2"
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
            className="ui-input mb-2"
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
          <div className="mb-2">
            <FilterMultiSelect
              title="Product Line"
              values={selectedProductLines}
              options={productLineOptions}
              allLabel="All product lines"
              countNoun="lines"
              searchPlaceholder="Search product lines"
              onChange={(v) => updateList("productLine", v)}
              fullWidth
              inline
              deferApply
            />
          </div>
          <div className="mb-2">
            <FilterMultiSelect
              title="Price Group"
              values={selectedPriceGroups}
              options={priceGroupOptions}
              allLabel="All price groups"
              countNoun="groups"
              searchPlaceholder="Search price groups"
              onChange={(v) => updateList("priceGroup", v)}
              fullWidth
              inline
              deferApply
            />
          </div>
        </div>
      )}
      <SidebarAuth collapsed={!showLabels} />
    </aside>
    {canAskMike ? (
    <AskMike
      open={askOpen}
      onClose={() => setAskOpen(false)}
      year={selectedYear}
      month={selectedMonth}
      salesman={selectedSalesman}
      branch={selectedBranch}
      productLine={selectedProductLines.join(",")}
      priceGroup={selectedPriceGroups.join(",")}
      customer={selectedCustomer}
      vendor={selectedVendor}
      product={selectedProduct}
      pendingQuestion={askPending}
      pendingPredict={askPendingPredict}
      onPendingConsumed={() => {
        setAskPending("");
        setAskPendingPredict(false);
      }}
    />
    ) : null}
    </>
  );
}
