"use client";
// @ts-nocheck

import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import AskMikeAdminEntry from "./admin/AskMikeAdminEntry";
import AskMike from "./AskMike";
import { DemoChromeCluster, DemoSidebarSlot } from "./DemoModeControls";
import ProductSwitcher from "./ProductSwitcher";
import SidebarAuth from "./SidebarAuth";
import SidebarFilters from "./SidebarFilters";
import { parseDimensionFilters, setCsvParam } from "../lib/dimensionFilters";
import {
  normalizeSalesmanOptions,
  parseSalesmanSearchParam,
  pruneSalesmanSelection,
  salesmanAllOptionLabel,
  writeSalesmanSearchParam,
} from "../lib/salesmanFilterUi";
import {
  homeNavMatches,
  matchingNavSubtabs,
  navQueryNeedle,
  navSectionMatches,
  navSubtabActive,
  stripSidebarFilterParams,
} from "../lib/sidebarRail";
import {
  selectedTenantId as sessionTenantId,
  TENANT_FILTER_LIST_PATH,
  parseAuthTenantsPayload,
  tenantsFromSession,
  tenantsForFilterSelect,
  type FilterTenant,
} from "../lib/auth/tenantFilter";
import { switchSessionTenant } from "../lib/auth/tenantSelection";
import { clearAllDashCache } from "../lib/format/dashCache";
import { parseProductFilter, sidebarTenantFromSearch } from "../lib/productFilter";
import { applyTenantToSearchParams } from "../lib/tenantScopeConstants";
import { sidebarYears } from "../lib/years";
import {
  applySearchParam,
  commitLiveSearchParams,
  hrefFromSearchParams,
  liveSearchParams,
  syncLiveSearchParams,
} from "../lib/urlSearchMerge";
import { briefFiltersDeferMs } from "../lib/executiveOverviewMode";
import { useSession } from "next-auth/react";
import { flattenedGroupSubtabs, groupNavSections, navGroupForSectionId, navSectionSearchName } from "../lib/nav/groups";
import {
  ASK_MIKE_TAB_ID,
  canAccessTab,
  expandedSectionName,
  NAV_SECTIONS,
  tabAccessFromUser,
  tabIdForPagePath,
  uniqueNavSubtabs,
} from "../lib/nav/tabs";
import {
  GROUP_DEFAULT_REPORT_API_PATH,
  GROUP_DEFAULT_REPORT_CHANGED_EVENT,
  hrefMapFromDefaults,
} from "../lib/groupDefaultReport/catalog";
import Icon from "./icons/Icon";

const dashboards = NAV_SECTIONS;

function expandedFromPath(pathname: string) {
  return expandedSectionName(pathname);
}

export default function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data: session, update: updateSession } = useSession();
  const isMaster = !!(session && session.user && session.user.isMaster);
  const tabAccess = tabAccessFromUser(session && session.user);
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
  const [askPendingWhyDown, setAskPendingWhyDown] = useState(null);
  const [salesmen, setSalesmen] = useState<string[]>([]);
  const [salesmanUserTypeFromApi, setSalesmanUserTypeFromApi] = useState<string | null>(null);
  const [salesmanAssignedFromApi, setSalesmanAssignedFromApi] = useState<string[]>([]);
  const [filterListsTenant, setFilterListsTenant] = useState<string | undefined>(undefined);
  const [salesmenCatalogTenant, setSalesmenCatalogTenant] = useState<string | null>(null);
  const filtersFetchSeq = useRef(0);
  const [branches, setBranches] = useState<string[]>([]);
  const [productLineOptions, setProductLineOptions] = useState<string[]>([]);
  const [priceGroupOptions, setPriceGroupOptions] = useState<string[]>([]);
  const [navQuery, setNavQuery] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(function () {
    const tabId = tabIdForPagePath(pathname);
    const group = tabId ? navGroupForSectionId(tabId) : null;
    return { [group ? group.id : "briefings"]: true };
  });
  const [tenants, setTenants] = useState<FilterTenant[]>([]);
  const [tenantsLoaded, setTenantsLoaded] = useState(false);
  const [tenantPending, setTenantPending] = useState(false);
  const [groupDefaultHrefs, setGroupDefaultHrefs] = useState<Record<string, string>>({});

  const selectedYear = searchParams.get("year") || "all";
  const selectedMonth = searchParams.get("month") || "all";
  const selectedSalesmen = parseSalesmanSearchParam(searchParams);
  const selectedBranch = searchParams.get("branch") || "all";
  const dimFilters = parseDimensionFilters(searchParams);
  const selectedProductLines = dimFilters.productLines;
  const selectedPriceGroups = dimFilters.priceGroups;
  const selectedCustomer = searchParams.get("customer") || "";
  const selectedVendor = searchParams.get("vendor") || "";
  const selectedProduct = searchParams.get("product") || searchParams.get("prod") || "";
  const whatIf = searchParams.get("whatIf") || "";
  const yearOptions = useMemo(() => sidebarYears(), []);
  const skuTenant = parseProductFilter(searchParams).productTenant;
  const rawUrlTenant = String(searchParams.get("tenant") || searchParams.get("tenantId") || "").trim();
  const urlTenant = sidebarTenantFromSearch({ urlTenant: rawUrlTenant, productTenant: skuTenant });
  const currentTenantId = urlTenant && urlTenant.toLowerCase() !== "all"
    ? urlTenant
    : session && session.user && session.user.tenantSelection && session.user.tenantSelection !== "all"
      ? String(session.user.tenantSelection)
      : sessionTenantId(session && session.user);
  const sessionTenants = useMemo(
    function () {
      return tenantsFromSession(session && session.user);
    },
    [session]
  );
  const tenantOptions = useMemo(
    function () {
      if (tenantsLoaded) return tenants;
      return tenantsForFilterSelect(sessionTenants, session && session.user);
    },
    [tenantsLoaded, tenants, sessionTenants, session]
  );
  const allowedTenantCount =
    session && session.user && Array.isArray(session.user.allowedTenantIds) ? session.user.allowedTenantIds.length : 0;
  const showAllTenants =
    !isMaster &&
    !(session && session.user && session.user.forceDemo) &&
    (allowedTenantCount > 1 || tenantOptions.length > 1);
  const selectedFilterTenantId =
    urlTenant && urlTenant.toLowerCase() === "all"
      ? "all"
      : urlTenant
        ? urlTenant
        : session && session.user && session.user.tenantSelection === "all"
          ? "all"
          : currentTenantId;

  if (filterListsTenant !== selectedFilterTenantId) {
    setFilterListsTenant(selectedFilterTenantId);
    if (filterListsTenant !== undefined) {
      setSalesmen([]);
      setSalesmenCatalogTenant(null);
      filtersFetchSeq.current += 1;
    }
  }

  const salesmanOptionsNow = normalizeSalesmanOptions(salesmen);
  const prunedSalesmen = pruneSalesmanSelection(selectedSalesmen, salesmanOptionsNow);
  const prunedSalesmanCsv = prunedSalesmen.length ? prunedSalesmen.join(",") : "all";

  syncLiveSearchParams(searchParams.toString());

  const updateFilter = useCallback(
    (key: string, value: string) => {
      const params = liveSearchParams(searchParams);
      applySearchParam(params, key, value);
      commitLiveSearchParams(params);
      router.replace(hrefFromSearchParams(pathname, params));
    },
    [searchParams, pathname, router]
  );

  const updateList = useCallback(
    (key: string, values: string[]) => {
      const params = liveSearchParams(searchParams);
      if (key === "salesman") writeSalesmanSearchParam(params, values);
      else setCsvParam(params, key, values);
      if (key === "productLine") params.delete("line");
      commitLiveSearchParams(params);
      router.replace(hrefFromSearchParams(pathname, params));
    },
    [searchParams, pathname, router]
  );

  const clearFilters = useCallback(() => {
    const params = stripSidebarFilterParams(liveSearchParams(searchParams));
    commitLiveSearchParams(params);
    router.replace(hrefFromSearchParams(pathname, params));
  }, [searchParams, pathname, router]);

  const onTenantChange = useCallback(
    async function (tenantId: string) {
      const nextId = String(tenantId || "").trim();
      if (!nextId || nextId === selectedFilterTenantId || tenantPending) return;
      setTenantPending(true);
      setSalesmen([]);
      setSalesmenCatalogTenant(null);
      filtersFetchSeq.current += 1;
      try {
        const params = liveSearchParams(searchParams);
        params.delete("salesman");
        params.delete("branch");
        params.delete("productLine");
        params.delete("priceGroup");
        params.delete("line");
        const switched = await switchSessionTenant({
          nextId: nextId,
          isMaster: isMaster,
          updateSession: updateSession,
        });
        if (!switched.ok) return;
        clearAllDashCache();
        applyTenantToSearchParams(params, switched.urlTenant);
        commitLiveSearchParams(params);
        router.replace(hrefFromSearchParams(pathname, params));
        router.refresh();
      } finally {
        setTenantPending(false);
      }
    },
    [selectedFilterTenantId, tenantPending, searchParams, pathname, router, isMaster, updateSession]
  );

  const buildHref = useCallback(
    (path: string) => {
      const params = new URLSearchParams();
      if (selectedYear !== "all") params.set("year", selectedYear);
      if (selectedMonth !== "all") params.set("month", selectedMonth);
      if (prunedSalesmen.length && path !== "/mikes-360/salesman") params.set("salesman", prunedSalesmen.join(","));
      if (selectedBranch !== "all") params.set("branch", selectedBranch);
      if (selectedProductLines.length) params.set("productLine", selectedProductLines.join(","));
      if (selectedPriceGroups.length) params.set("priceGroup", selectedPriceGroups.join(","));
      if (selectedFilterTenantId && selectedFilterTenantId !== "all") params.set("tenant", selectedFilterTenantId);
      if (
        selectedProduct &&
        (path === "/invoice-dash/margin" ||
          path === "/what-if/invoice/margin" ||
          path === "/open-order-dash/orders" ||
          path === "/what-if/open-orders/orders" ||
          path === "/what-if/open-orders/quotes" ||
          path === "/what-if/open-orders/customer-breakdown")
      ) {
        params.set("product", selectedProduct);
      }
      if (
        whatIf &&
        (path === "/what-if" ||
          path.indexOf("/what-if/") === 0 ||
          path.indexOf("/invoice-dash") === 0 ||
          path.indexOf("/open-order-dash") === 0 ||
          path.indexOf("/returns-dash") === 0 ||
          path.indexOf("/gl-dash") === 0 ||
          path.indexOf("/ar-ap-dash") === 0 ||
          path.indexOf("/inventory-dash") === 0 ||
          path.indexOf("/operations-dash") === 0 ||
          path.indexOf("/purchasing-dash") === 0)
      ) {
        params.set("whatIf", whatIf);
      }
      const qs = params.toString();
      return qs ? `${path}?${qs}` : path;
    },
    [selectedYear, selectedMonth, prunedSalesmen, selectedBranch, selectedProductLines, selectedPriceGroups, selectedFilterTenantId, selectedProduct, whatIf]
  );

  useEffect(() => {
    setExpanded(expandedFromPath(pathname));
    setMobileOpen(false);
    const tabId = tabIdForPagePath(pathname);
    const group = tabId ? navGroupForSectionId(tabId) : null;
    const groupId = group ? group.id : "briefings";
    setOpenGroups(function (prev) {
      if (prev[groupId]) return prev;
      return Object.assign({}, prev, { [groupId]: true });
    });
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
  const navNeedle = navQueryNeedle(navQuery);
  const searching = !!navNeedle;
  const shownDashboards = searching
    ? visibleDashboards.filter(function (dash) {
        return navSectionMatches({ name: navSectionSearchName(dash), subtabs: dash.subtabs }, navQuery);
      })
    : visibleDashboards;
  const groupedDashboards = groupNavSections(shownDashboards);
  const showHome = homeNavMatches(navQuery);

  useEffect(() => {
    function onAsk(event: Event) {
      const detail = (event as CustomEvent).detail || {};
      setAskPending(String(detail.question || "").trim());
      setAskPendingPredict(detail.predict === true);
      setAskPendingWhyDown(detail.whyDownContext || null);
      setAskOpen(true);
    }
    window.addEventListener("mcubed:ask-mike", onAsk);
    return () => window.removeEventListener("mcubed:ask-mike", onAsk);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(GROUP_DEFAULT_REPORT_API_PATH, { cache: "no-store" })
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (cancelled) return;
        setGroupDefaultHrefs(hrefMapFromDefaults(Array.isArray(d && d.defaults) ? d.defaults : []));
      })
      .catch(function () {
        if (!cancelled) setGroupDefaultHrefs({});
      });
    function onDefault(event: Event) {
      const detail = (event as CustomEvent).detail || {};
      const groupKey = String(detail.groupKey || "").trim();
      const href = String(detail.href || "").trim();
      if (!groupKey) return;
      setGroupDefaultHrefs(function (prev) {
        const next = Object.assign({}, prev);
        if (href) next[groupKey] = href;
        else delete next[groupKey];
        return next;
      });
    }
    window.addEventListener(GROUP_DEFAULT_REPORT_CHANGED_EVENT, onDefault);
    return function () {
      cancelled = true;
      window.removeEventListener(GROUP_DEFAULT_REPORT_CHANGED_EVENT, onDefault);
    };
  }, [currentTenantId]);

  useEffect(() => {
    let cancelled = false;
    fetch(TENANT_FILTER_LIST_PATH)
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (cancelled) return;
        setTenants(parseAuthTenantsPayload(d));
        setTenantsLoaded(true);
      })
      .catch(function () {});
    return function () {
      cancelled = true;
    };
  }, [currentTenantId]);

  useEffect(() => {
    let cancelled = false;
    const requestTenant = selectedFilterTenantId;
    const seq = ++filtersFetchSeq.current;
    const params = new URLSearchParams();
    if (selectedYear !== "all") params.set("year", selectedYear);
    if (selectedMonth !== "all") params.set("month", selectedMonth);
    if (selectedFilterTenantId && selectedFilterTenantId !== "all") params.set("tenant", selectedFilterTenantId);
    const qs = params.toString();
    const timer = setTimeout(function () {
      fetch(`/api/filters${qs ? `?${qs}` : ""}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => {
          if (cancelled || seq !== filtersFetchSeq.current || d?.error) return;
          setSalesmen(Array.isArray(d.salesmanOptions) && d.salesmanOptions.length ? d.salesmanOptions : Array.isArray(d.salesmen) ? d.salesmen : []);
          setBranches(Array.isArray(d.branches) ? d.branches : []);
          setProductLineOptions(Array.isArray(d.productLines) ? d.productLines : []);
          setPriceGroupOptions(Array.isArray(d.priceGroups) ? d.priceGroups : []);
          setSalesmanUserTypeFromApi(d.salesmanUserType ? String(d.salesmanUserType) : null);
          setSalesmanAssignedFromApi(Array.isArray(d.salesmanAssignedCodes) ? d.salesmanAssignedCodes : []);
          setSalesmenCatalogTenant(requestTenant);
        })
        .catch(() => {});
    }, briefFiltersDeferMs(pathname));
    return function () {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedYear, selectedMonth, pathname, currentTenantId, selectedFilterTenantId]);

  useEffect(() => {
    if (salesmenCatalogTenant !== selectedFilterTenantId) return;
    const next = pruneSalesmanSelection(selectedSalesmen, normalizeSalesmanOptions(salesmen));
    if (next.join("\0") === selectedSalesmen.join("\0")) return;
    updateList("salesman", next);
  }, [salesmenCatalogTenant, selectedFilterTenantId, selectedSalesmen, salesmen, updateList]);

  return (
    <>
    <header
      className="lg:hidden fixed top-0 inset-x-0 z-40 overflow-visible border-b border-m-border bg-m-sidebar/95 backdrop-blur-md"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <div className="h-14 px-2 flex items-center gap-2">
        <button
          type="button"
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-m-text hover:bg-m-card/70"
          aria-expanded={mobileOpen}
          aria-controls="app-sidebar"
          onClick={() => setMobileOpen(true)}
        >
          <span className="sr-only">Open navigation</span>
          <Icon name="menu" size={20} />
        </button>
        <ProductSwitcher variant="inline" compactMark className="min-w-0 flex-1" isMaster={isMaster} />
        <AskMikeAdminEntry variant="chip" visible={isMaster} />
        <DemoChromeCluster compact />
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
      <div className={`${showLabels ? "p-4" : "px-2 py-3"} relative z-10 overflow-visible border-b border-m-border`}>
        <div className={`flex mb-3 ${showLabels ? "items-center gap-2" : "flex-col items-center gap-2"}`}>
          <ProductSwitcher
            variant="stacked"
            collapsed={!showLabels}
            className={showLabels ? "min-w-0 flex-1" : ""}
            isMaster={isMaster}
          />
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className={`hidden lg:inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-m-text-muted hover:bg-m-card hover:text-m-text ${collapsed ? "" : "ml-auto"}`}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <Icon name={collapsed ? "chevron-right" : "chevron-left"} size={20} />
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden ml-auto h-11 px-3 rounded-lg border border-m-border text-sm text-m-text"
          >
            Close
          </button>
        </div>
        <DemoSidebarSlot collapsed={!showLabels} />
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
        {isMaster ? (
          <AskMikeAdminEntry variant="nav" visible className="mt-2" collapsed={!showLabels} />
        ) : null}
      </div>
      <SidebarFilters
        collapsed={!showLabels}
        tenants={tenantOptions}
        selectedTenantId={selectedFilterTenantId}
        showAllTenants={showAllTenants}
        onTenantChange={onTenantChange}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        selectedSalesman={prunedSalesmanCsv}
        selectedSalesmen={prunedSalesmen}
        salesmanAllLabel={salesmanAllOptionLabel(salesmanUserTypeFromApi || (session && session.user ? session.user.userType : null))}
        salesmanUserType={salesmanUserTypeFromApi || (session && session.user ? session.user.userType : null)}
        salesmanAssignedCodes={salesmanAssignedFromApi.length ? salesmanAssignedFromApi : session && session.user ? session.user.slsmanCodes : []}
        selectedBranch={selectedBranch}
        selectedProductLines={selectedProductLines}
        selectedPriceGroups={selectedPriceGroups}
        yearOptions={yearOptions}
        salesmen={salesmen}
        branches={branches}
        productLineOptions={productLineOptions}
        priceGroupOptions={priceGroupOptions}
        updateFilter={updateFilter}
        updateList={updateList}
        clearFilters={clearFilters}
      />
      <nav className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {showLabels ? (
          <div className="shrink-0 px-2 pt-2 pb-1">
            <label htmlFor="sidebar-nav-search" className="sr-only">
              Jump to section
            </label>
            <input
              id="sidebar-nav-search"
              type="search"
              value={navQuery}
              onChange={(e) => setNavQuery(e.target.value)}
              placeholder="Jump to…"
              className="ui-input min-h-10"
              autoComplete="off"
            />
          </div>
        ) : null}
        <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2">
        {showHome ? (
        <Link
          href={buildHref("/")}
          aria-current={pathname === "/" ? "page" : undefined}
          className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-colors min-h-11 rounded-lg ${
            pathname === "/"
              ? "text-m-text bg-m-card"
              : "text-m-text hover:text-m-text hover:bg-m-card/50"
          }`}
        >
          <span className="icon-well icon-well-nav">
            <Icon name="home" size={20} />
          </span>
          {showLabels ? <span className="flex-1 text-left">Home</span> : null}
        </Link>
        ) : null}
        {groupedDashboards.map(function (bucket) {
          const groupOpen = searching || !!openGroups[bucket.group.id];
          const flatSubs = showLabels ? flattenedGroupSubtabs(bucket.group, bucket.sections) : null;
          const flatLinks = flatSubs
            ? searching
              ? matchingNavSubtabs({ name: bucket.group.name, subtabs: flatSubs }, navQuery)
              : flatSubs
            : null;
          return (
          <div key={bucket.group.id} className="mb-1" data-testid="bi-nav-group" data-nav-group={bucket.group.id}>
            {showLabels ? (
              <button
                type="button"
                onClick={function () {
                  setOpenGroups(function (prev) {
                    return Object.assign({}, prev, { [bucket.group.id]: !prev[bucket.group.id] });
                  });
                }}
                className="flex min-h-8 w-full items-center gap-2 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-m-text-muted hover:text-m-text"
                aria-expanded={groupOpen}
              >
                <span className="flex-1 text-left">{bucket.group.name}</span>
                <Icon name={groupOpen ? "chevron-down" : "chevron-right"} size={16} className="text-commentary" />
              </button>
            ) : null}
            {flatLinks && groupOpen ? (
              <div className="mt-0.5 mb-1 space-y-0.5">
                {flatLinks.map(function (tab) {
                  return (
                    <Link
                      key={tab.path}
                      href={buildHref(tab.path)}
                      className={`block rounded-lg px-3 py-2.5 pl-11 text-sm transition-colors min-h-11 ${
                        navSubtabActive(
                          pathname,
                          tab.path,
                          flatLinks.map(function (row) {
                            return row.path;
                          })
                        )
                          ? "bg-m-accent/10 text-m-accent font-medium"
                          : "text-m-text hover:text-m-text hover:bg-m-card/40"
                      }`}
                    >
                      {tab.name}
                    </Link>
                  );
                })}
              </div>
            ) : null}
            {!flatLinks && (groupOpen || !showLabels)
              ? bucket.sections.map(function (dash) {
                  const sectionOpen = searching || expanded === dash.name;
                  const matched = searching
                    ? matchingNavSubtabs(
                        { name: navSectionSearchName(dash), subtabs: dash.subtabs },
                        navQuery
                      )
                    : dash.subtabs;
                  const subtabs = uniqueNavSubtabs({
                    name: dash.name,
                    href: dash.href,
                    subtabs: matched,
                  });
                  return (
                  <div key={dash.id} className="mb-0.5">
                    {dash.path && !dash.subtabs.length ? (
                      <Link
                        href={dash.disabled ? pathname : buildHref(dash.path)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-colors min-h-11 rounded-lg ${
                          dash.disabled
                            ? "text-m-text cursor-not-allowed opacity-50"
                            : pathname === dash.path
                            ? "text-m-text bg-m-card"
                            : "text-m-text hover:text-m-text hover:bg-m-card/50"
                        }`}
                      >
                        <span className="icon-well icon-well-nav">
                          <Icon name={dash.icon} size={20} />
                        </span>
                        {showLabels && (
                          <>
                            <span className="flex-1 text-left">{dash.name}</span>
                            {dash.disabled ? <span className="text-xs text-m-text-muted">Soon</span> : null}
                          </>
                        )}
                      </Link>
                    ) : (
                    <Link
                      href={dash.disabled ? pathname : buildHref(groupDefaultHrefs[dash.id] || dash.href)}
                      onClick={function () {
                        if (!dash.disabled) setExpanded(dash.name);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-colors min-h-11 rounded-lg ${
                        dash.disabled
                          ? "text-m-text cursor-not-allowed opacity-50"
                          : sectionOpen
                          ? "text-m-text bg-m-card"
                          : "text-m-text hover:text-m-text hover:bg-m-card/50"
                      }`}
                    >
                      <span className="icon-well icon-well-nav">
                        <Icon name={dash.icon} size={20} />
                      </span>
                      {showLabels && (
                        <>
                          <span className="flex-1 text-left">{dash.name}</span>
                          {dash.disabled && <span className="text-xs text-m-text-muted">Soon</span>}
                          {!dash.disabled && (
                            <Icon name={sectionOpen ? "chevron-down" : "chevron-right"} size={16} className="text-commentary" />
                          )}
                        </>
                      )}
                    </Link>
                    )}
                    {showLabels && sectionOpen && subtabs.length > 0 && (
                      <div className="mt-0.5 mb-1 space-y-0.5">
                        {subtabs.map((tab) => (
                          <Link
                            key={tab.path}
                            href={buildHref(tab.path)}
                            className={`block rounded-lg px-3 py-2.5 pl-11 text-sm transition-colors min-h-11 ${
                              navSubtabActive(
                                pathname,
                                tab.path,
                                subtabs.map(function (row) {
                                  return row.path;
                                })
                              )
                                ? "bg-m-accent/10 text-m-accent font-medium"
                                : "text-m-text hover:text-m-text hover:bg-m-card/40"
                            }`}
                          >
                            {tab.name}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                  );
                })
              : null}
          </div>
          );
        })}
        {searching && !showHome && shownDashboards.length === 0 ? (
          <p className="px-3 py-4 text-sm text-m-text-muted">No sections match</p>
        ) : null}
        </div>
      </nav>
      <SidebarAuth collapsed={!showLabels} selectedTenantId={selectedFilterTenantId} tenants={tenantOptions} />
    </aside>
    {canAskMike ? (
    <AskMike
      open={askOpen}
      onClose={() => setAskOpen(false)}
      year={selectedYear}
      month={selectedMonth}
      salesman={prunedSalesmanCsv}
      branch={selectedBranch}
      productLine={selectedProductLines.join(",")}
      priceGroup={selectedPriceGroups.join(",")}
      customer={selectedCustomer}
      vendor={selectedVendor}
      product={selectedProduct}
      pendingQuestion={askPending}
      pendingPredict={askPendingPredict}
      pendingWhyDownContext={askPendingWhyDown}
      onPendingConsumed={() => {
        setAskPending("");
        setAskPendingPredict(false);
        setAskPendingWhyDown(null);
      }}
    />
    ) : null}
    </>
  );
}
