"use client";
// @ts-nocheck

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { FilterMultiSelect } from "./OpenOrderControls";
import Icon from "./icons/Icon";
import SalesmanFilter from "./SalesmanFilter";
import {
  countActiveSidebarFilters,
  readSidebarFiltersOpen,
  sidebarFilterChips,
  sidebarFilterSummary,
  sidebarYearIdleChip,
  writeSidebarFiltersOpen,
} from "../lib/sidebarRail";
import { tenantListHasId, uniqueTenantsById, type FilterTenant } from "../lib/auth/tenantFilter";
import { ALL_TENANTS_LABEL, ALL_TENANTS_SELECTION } from "../lib/tenantScopeConstants";
import { DEMO_COMPANY_NAME, overlayProductLinePickerLabel, overlaySalesmanCode, overlaySalesmanName, overlaySisterCompany } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";
import {
  formatSeasonalSalesmanLabel,
  formatSeasonalSalesmanOptionLabel,
  isSeasonalNoShowPath,
} from "../lib/seasonalSalesmanLabel";
import {
  displaySalesmanSelection,
  formatSalesmanOptionLabel,
  normalizeSalesmanOptions,
  salesmanAllOptionLabel,
  salesmanCodeForOverlay,
  type SalesmanFilterOption,
} from "../lib/salesmanFilterUi";

type SidebarFiltersProps = {
  tenants: FilterTenant[];
  selectedTenantId: string;
  showAllTenants?: boolean;
  onTenantChange: (tenantId: string) => void;
  selectedYear: string;
  selectedMonth: string;
  selectedSalesman: string;
  selectedSalesmen?: string[];
  salesmanAllLabel?: string;
  salesmanUserType?: string | null;
  salesmanAssignedCodes?: string[] | null;
  selectedBranch: string;
  selectedProductLines: string[];
  selectedPriceGroups: string[];
  yearOptions: number[];
  salesmen: Array<SalesmanFilterOption | string>;
  branches: string[];
  productLineOptions: string[];
  priceGroupOptions: string[];
  updateFilter: (key: string, value: string) => void;
  updateList: (key: string, values: string[]) => void;
  clearFilters: () => void;
  collapsed?: boolean;
};

function tenantOptionLabel(tenant: FilterTenant, demo: boolean, activeId: string) {
  if (!demo) return tenant.displayLabel;
  if (tenant.id === activeId) return DEMO_COMPANY_NAME;
  return overlaySisterCompany(tenant.id);
}

function dimensionChipLabels(
  selected: string[],
  options: unknown[],
  demoMode: boolean,
  overlay: (value: string) => string
) {
  const list = Array.isArray(selected) ? selected : [];
  const opts = Array.isArray(options) ? options : [];
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const code = String(list[i] || "").trim();
    if (!code) continue;
    let label = "";
    for (let j = 0; j < opts.length; j++) {
      const opt = opts[j];
      if (opt && typeof opt === "object") {
        const rec = opt as { value?: unknown; id?: unknown; label?: unknown; name?: unknown };
        const value = String(rec.value || rec.id || "");
        if (value === code) {
          label = String(rec.label || rec.name || "");
          break;
        }
      } else if (String(opt) === code) {
        label = demoMode ? overlay(code) : code;
        break;
      }
    }
    out.push(label || (demoMode ? overlay(code) : code));
  }
  return out;
}

export default function SidebarFilters({
  tenants,
  selectedTenantId,
  showAllTenants = false,
  onTenantChange,
  selectedYear,
  selectedMonth,
  selectedSalesman,
  selectedSalesmen,
  salesmanAllLabel,
  salesmanUserType,
  salesmanAssignedCodes,
  selectedBranch,
  selectedProductLines,
  selectedPriceGroups,
  yearOptions,
  salesmen,
  branches,
  productLineOptions,
  priceGroupOptions,
  updateFilter,
  updateList,
  clearFilters,
  collapsed = false,
}: SidebarFiltersProps) {
  const { enabled: demoMode } = useDemoMode();
  const pathname = usePathname();
  const seasonal = isSeasonalNoShowPath(pathname);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(readSidebarFiltersOpen());
  }, []);

  function toggleOpen() {
    setOpen(function (prev) {
      const next = !prev;
      writeSidebarFiltersOpen(next);
      return next;
    });
  }

  const tenantOptions = uniqueTenantsById(Array.isArray(tenants) ? tenants : []);
  const currentTenant = tenantOptions.find(function (t) {
    return t.id === selectedTenantId || (t.companyTag && t.companyTag.toLowerCase() === String(selectedTenantId || "").toLowerCase());
  });
  const salesmanOptions = normalizeSalesmanOptions(salesmen);
  const selectedCodes = Array.isArray(selectedSalesmen)
    ? selectedSalesmen
    : selectedSalesman && selectedSalesman !== "all"
      ? selectedSalesman.split(",")
      : [];
  const resolvedAllLabel = salesmanAllLabel || salesmanAllOptionLabel(salesmanUserType);
  const labeledOptions = salesmanOptions.map(function (opt) {
    if (seasonal) {
      if (!demoMode) return { value: opt.value, label: formatSeasonalSalesmanOptionLabel(opt) };
      const code = salesmanCodeForOverlay(opt.value);
      const colon = String(opt.value || "").indexOf(":");
      return {
        value: opt.value,
        label: formatSeasonalSalesmanLabel({
          code: overlaySalesmanCode(code),
          name: overlaySalesmanName(code),
          tenantTag: colon > 0 ? String(opt.value).slice(0, colon) : "",
        }),
      };
    }
    if (!demoMode) return { value: opt.value, label: formatSalesmanOptionLabel(opt) };
    const code = salesmanCodeForOverlay(opt.value);
    return {
      value: opt.value,
      label: overlaySalesmanName(code) + " (" + overlaySalesmanCode(code) + ")",
    };
  });
  const combinedSelected =
    selectedTenantId === ALL_TENANTS_SELECTION || String(selectedTenantId || "").toLowerCase() === "all";
  const snapshot = {
    tenantLabel: combinedSelected
      ? ALL_TENANTS_LABEL
      : currentTenant
      ? tenantOptionLabel(currentTenant, demoMode, selectedTenantId)
      : demoMode
        ? DEMO_COMPANY_NAME
        : "",
    year: selectedYear,
    month: selectedMonth,
    salesman: selectedCodes.length ? selectedCodes.join(",") : "all",
    salesmanDisplay: displaySalesmanSelection(selectedCodes, labeledOptions, resolvedAllLabel),
    salesmanAllLabel: resolvedAllLabel,
    branch: selectedBranch,
    productLines: dimensionChipLabels(selectedProductLines, productLineOptions, demoMode, overlayProductLinePickerLabel),
    priceGroups: dimensionChipLabels(selectedPriceGroups, priceGroupOptions, demoMode, overlayProductLinePickerLabel),
    pathname: pathname,
  };
  const yearIdle = sidebarYearIdleChip(pathname);
  const activeCount = countActiveSidebarFilters({
    tenantLabel: snapshot.tenantLabel,
    year: selectedYear,
    month: selectedMonth,
    salesman: selectedSalesman,
    branch: selectedBranch,
    productLines: selectedProductLines,
    priceGroups: selectedPriceGroups,
  });
  const chips = sidebarFilterChips(snapshot);
  const summary = sidebarFilterSummary(snapshot);
  const label = activeCount > 0 ? "Filters (" + activeCount + " active)" : "Filters";

  if (collapsed) {
    return (
      <div className="shrink-0 border-b border-m-border bg-m-sidebar px-1 py-1.5" data-testid="sidebar-filter-summary">
        <div className="flex flex-col items-center gap-1" data-testid="sidebar-filter-chips" title={summary}>
          {chips.map(function (chip) {
            return (
              <span
                key={chip.id}
                title={chip.label + ": " + chip.value}
                className={`block w-full truncate text-center text-[10px] leading-tight ${
                  chip.active ? "font-semibold text-white" : "text-m-text-muted"
                }`}
              >
                {chip.compact}
              </span>
            );
          })}
        </div>
        <button
          type="button"
          onClick={clearFilters}
          disabled={activeCount === 0}
          data-testid="clear-filters"
          title="Clear filters"
          aria-label="Clear filters"
          className={`mt-1.5 w-full rounded px-0.5 py-1 text-[10px] font-semibold leading-tight ${
            activeCount === 0 ? "cursor-not-allowed text-m-text-muted/50" : "text-m-accent hover:bg-m-card/70 hover:text-white"
          }`}
        >
          Clear
        </button>
      </div>
    );
  }

  return (
    <div className="shrink-0 border-b border-m-border bg-m-sidebar" data-testid="sidebar-filter-summary">
      <div className="flex items-stretch gap-1 px-2 pt-2">
        <button
          type="button"
          onClick={toggleOpen}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 text-left hover:bg-m-card/70"
          aria-expanded={open}
          aria-controls={open ? "sidebar-filters-panel" : undefined}
          title={summary || label}
        >
          <span className="shrink-0 text-m-text-muted" aria-hidden="true">
            <Icon name={open ? "chevron-down" : "chevron-right"} size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-white">{label}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={clearFilters}
          disabled={activeCount === 0}
          data-testid="clear-filters"
          className={`shrink-0 self-center rounded-lg px-2 py-1.5 text-xs font-semibold ${
            activeCount === 0
              ? "cursor-not-allowed text-m-text-muted/50"
              : "text-m-accent hover:bg-m-card/70 hover:text-white"
          }`}
        >
          Clear filters
        </button>
      </div>
      <div className="flex flex-wrap gap-1 px-3 pb-2 pt-1.5" data-testid="sidebar-filter-chips">
        {chips.map(function (chip) {
          return (
            <span
              key={chip.id}
              title={chip.label + ": " + chip.value}
              className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-4 ${
                chip.active
                  ? "border-m-accent/40 bg-m-accent/10 text-white"
                  : "border-m-border bg-m-card/50 text-m-text"
              }`}
            >
              <span className="shrink-0 text-m-text-muted">{chip.label}</span>
              <span className="min-w-0 truncate font-medium">{chip.value}</span>
            </span>
          );
        })}
      </div>
      {open ? (
        <div id="sidebar-filters-panel" className="max-h-[min(38vh,22rem)] overflow-y-auto px-3 pb-3">
          <select
            value={selectedYear}
            onChange={(e) => updateFilter("year", e.target.value)}
            className="ui-input mb-2"
            title="Year"
          >
            <option value="all">{yearIdle.option}</option>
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
            title="Month"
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
          <div className="mb-2">
            <SalesmanFilter
              options={salesmanOptions}
              values={selectedCodes}
              userType={salesmanUserType}
              assignedCodes={salesmanAssignedCodes}
              allLabel={resolvedAllLabel}
              onChange={(v) => updateList("salesman", v)}
              fullWidth
              inline
            />
          </div>
          {showAllTenants || tenantOptions.length > 1 ? (
          <select
            value={selectedTenantId}
            onChange={(e) => onTenantChange(e.target.value)}
            className="ui-input mb-2"
            title="Tenant"
            data-testid="sidebar-tenant-select"
          >
            {showAllTenants && !demoMode ? (
              <option value={ALL_TENANTS_SELECTION}>{ALL_TENANTS_LABEL}</option>
            ) : null}
            {selectedTenantId &&
            selectedTenantId !== ALL_TENANTS_SELECTION &&
            !tenantListHasId(tenantOptions, selectedTenantId) && (
              <option value={selectedTenantId}>
                {currentTenant
                  ? tenantOptionLabel(currentTenant, demoMode, selectedTenantId)
                  : demoMode
                    ? DEMO_COMPANY_NAME
                    : selectedTenantId}
              </option>
            )}
            {tenantOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {tenantOptionLabel(t, demoMode, selectedTenantId)}
              </option>
            ))}
          </select>
          ) : null}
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
          <div>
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
      ) : null}
    </div>
  );
}
