/**
 * AskMike Service routes (A owns this file; B/C/D import, do not edit without A's review).
 *
 * Page routes live under /service, APIs under /api/service. Sub-route owners:
 *   A (Coder 1): dashboard, reports, settings, technicians
 *   B (Coder 2): customers, locations, equipment, pricebook, import
 *   C (Coder 4): jobs, dispatch, my-day
 *   D (Coder 5): estimates (+ present/print), invoices (+ print), payments
 */

import type { IconName } from "../icons";

export const SERVICE_HREF = "/service";
export const SERVICE_API = "/api/service";

// Pages
export const SERVICE_DASHBOARD_HREF = "/service/dashboard";
export const SERVICE_DASHBOARD_PAGE_HREF = SERVICE_DASHBOARD_HREF;
export const SERVICE_DISPATCH_HREF = "/service/dispatch";
export const SERVICE_CUSTOMERS_HREF = "/service/customers";
export const SERVICE_JOBS_HREF = "/service/jobs";
export const SERVICE_MY_DAY_HREF = "/service/my-day";
export const SERVICE_ESTIMATES_HREF = "/service/estimates";
export const SERVICE_INVOICES_HREF = "/service/invoices";
export const SERVICE_PRICEBOOK_HREF = "/service/pricebook";
export const SERVICE_REPORTS_HREF = "/service/reports";
export const SERVICE_IMPORT_HREF = "/service/import";
export const SERVICE_SETTINGS_HREF = "/service/settings";

export function serviceCustomerHref(id: string): string {
  return SERVICE_CUSTOMERS_HREF + "/" + encodeURIComponent(id);
}
export type ServiceJobTab = "overview" | "estimates" | "invoice";
export function serviceJobHref(id: string, tab?: ServiceJobTab): string {
  const base = SERVICE_JOBS_HREF + "/" + encodeURIComponent(id);
  return tab && tab !== "overview" ? base + "?tab=" + tab : base;
}
export function serviceEstimatePresentHref(id: string): string {
  return SERVICE_ESTIMATES_HREF + "/" + encodeURIComponent(id) + "/present";
}
export function serviceEstimatePrintHref(id: string): string {
  return SERVICE_ESTIMATES_HREF + "/" + encodeURIComponent(id) + "/print";
}
export function serviceInvoiceHref(id: string): string {
  return SERVICE_INVOICES_HREF + "/" + encodeURIComponent(id);
}
export function serviceInvoicePrintHref(id: string): string {
  return SERVICE_INVOICES_HREF + "/" + encodeURIComponent(id) + "/print";
}
/** Dispatch board for a date (YYYY-MM-DD in the tenant time zone). */
export function serviceDispatchHref(date?: string | null): string {
  return date ? SERVICE_DISPATCH_HREF + "?date=" + encodeURIComponent(date) : SERVICE_DISPATCH_HREF;
}

// APIs (A)
export const SERVICE_DASHBOARD_API = "/api/service/dashboard";
export const SERVICE_REPORTS_API = "/api/service/reports";
export const SERVICE_SETTINGS_API = "/api/service/settings";
export const SERVICE_TECHNICIANS_API = "/api/service/technicians";
export const SERVICE_SETUP_API = "/api/service/setup";
// APIs (B)
export const SERVICE_CUSTOMERS_API = "/api/service/customers";
export const SERVICE_LOCATIONS_API = "/api/service/locations";
export const SERVICE_EQUIPMENT_API = "/api/service/equipment";
export const SERVICE_PRICEBOOK_PARTS_API = "/api/service/pricebook/parts";
export const SERVICE_PRICEBOOK_SERVICES_API = "/api/service/pricebook/services";
export const SERVICE_PRICEBOOK_MODELS_API = "/api/service/pricebook/models";
export const SERVICE_IMPORT_API = "/api/service/import";
// APIs (C)
export const SERVICE_JOBS_API = "/api/service/jobs";
export const SERVICE_DISPATCH_API = "/api/service/dispatch";
// APIs (D)
export const SERVICE_ESTIMATES_API = "/api/service/estimates";
export const SERVICE_ESTIMATE_QUICK_ADD_API = "/api/service/estimates/quick-add";
export const SERVICE_INVOICES_API = "/api/service/invoices";
export const SERVICE_PAYMENTS_API = "/api/service/payments";

export type ServiceNavId =
  | "dashboard"
  | "dispatch"
  | "customers"
  | "jobs"
  | "estimates"
  | "invoices"
  | "pricebook"
  | "reports"
  | "import"
  | "settings";

export type ServiceNavItem = {
  id: ServiceNavId;
  name: string;
  path: string;
  icon: IconName;
  /** Dispatch shows the unassigned-job count. */
  badge?: "unassigned";
};

/** Left nav for ServiceShell. My Day is the tech phone page and is linked from Dispatch / Jobs, not here. */
export const SERVICE_NAV: ServiceNavItem[] = [
  { id: "dashboard", name: "Dashboard", path: SERVICE_DASHBOARD_HREF, icon: "home" },
  { id: "dispatch", name: "Dispatch", path: SERVICE_DISPATCH_HREF, icon: "map-pin", badge: "unassigned" },
  { id: "customers", name: "Customers", path: SERVICE_CUSTOMERS_HREF, icon: "user" },
  { id: "jobs", name: "Jobs", path: SERVICE_JOBS_HREF, icon: "clipboard-list" },
  { id: "estimates", name: "Estimates", path: SERVICE_ESTIMATES_HREF, icon: "file-pen" },
  { id: "invoices", name: "Invoices", path: SERVICE_INVOICES_HREF, icon: "receipt" },
  { id: "pricebook", name: "Pricebook", path: SERVICE_PRICEBOOK_HREF, icon: "package" },
  { id: "reports", name: "Reports", path: SERVICE_REPORTS_HREF, icon: "bar-chart-3" },
  { id: "import", name: "Import", path: SERVICE_IMPORT_HREF, icon: "download" },
  { id: "settings", name: "Settings", path: SERVICE_SETTINGS_HREF, icon: "settings" },
];

/** Dashboard is /service (redirect) and /service/dashboard; every other item matches its subtree. */
export function serviceNavActive(pathname: string, itemPath: string): boolean {
  const path = pathname || "";
  if (itemPath === SERVICE_DASHBOARD_HREF) {
    return (
      path === SERVICE_HREF ||
      path === SERVICE_HREF + "/" ||
      path === SERVICE_DASHBOARD_HREF ||
      path.startsWith(SERVICE_DASHBOARD_HREF + "/")
    );
  }
  return path === itemPath || path.startsWith(itemPath + "/");
}

export function isServicePathname(pathname: string): boolean {
  const path = pathname || "";
  return (
    path === SERVICE_HREF ||
    path.startsWith(SERVICE_HREF + "/") ||
    path === SERVICE_API ||
    path.startsWith(SERVICE_API + "/")
  );
}
