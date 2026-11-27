/**
 * Client-safe route constants (Stream B shim of A's `routes.ts`).
 * Delete after merging Stream A and import from `./routes` instead.
 */

export const SERVICE_HREF = "/service";
export const SERVICE_DASHBOARD_HREF = "/service";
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

export const SERVICE_CUSTOMERS_API = "/api/service/customers";
export const SERVICE_LOCATIONS_API = "/api/service/locations";
export const SERVICE_EQUIPMENT_API = "/api/service/equipment";
export const SERVICE_PRICEBOOK_PARTS_API = "/api/service/pricebook/parts";
export const SERVICE_PRICEBOOK_SERVICES_API = "/api/service/pricebook/services";
export const SERVICE_PRICEBOOK_MODELS_API = "/api/service/pricebook/models";
export const SERVICE_IMPORT_API = "/api/service/import";
export const SERVICE_IMPORT_PREVIEW_API = "/api/service/import/preview";
export const SERVICE_IMPORT_COMMIT_API = "/api/service/import/commit";
export const SERVICE_JOBS_API = "/api/service/jobs";
export const SERVICE_DISPATCH_API = "/api/service/dispatch";
export const SERVICE_ESTIMATES_API = "/api/service/estimates";
export const SERVICE_ESTIMATE_QUICK_ADD_API = "/api/service/estimates/quick-add";
export const SERVICE_INVOICES_API = "/api/service/invoices";
export const SERVICE_PAYMENTS_API = "/api/service/payments";
export const SERVICE_TECHNICIANS_API = "/api/service/technicians";
export const SERVICE_SETTINGS_API = "/api/service/settings";
export const SERVICE_DASHBOARD_API = "/api/service/dashboard";
export const SERVICE_REPORTS_API = "/api/service/reports";

export function serviceCustomerHref(id: string): string {
  return SERVICE_CUSTOMERS_HREF + "/" + encodeURIComponent(id);
}

export function serviceJobHref(id: string, tab?: "overview" | "estimates" | "invoice"): string {
  const base = SERVICE_JOBS_HREF + "/" + encodeURIComponent(id);
  if (tab === "estimates" || tab === "invoice") return base + "?tab=" + tab;
  return base;
}

export function serviceInvoiceHref(id: string): string {
  return SERVICE_INVOICES_HREF + "/" + encodeURIComponent(id);
}

export function serviceEstimatePresentHref(id: string): string {
  return SERVICE_ESTIMATES_HREF + "/" + encodeURIComponent(id) + "/present";
}

export function serviceEstimatePrintHref(id: string): string {
  return SERVICE_ESTIMATES_HREF + "/" + encodeURIComponent(id) + "/print";
}

export function serviceInvoicePrintHref(id: string): string {
  return SERVICE_INVOICES_HREF + "/" + encodeURIComponent(id) + "/print";
}

export function serviceDispatchHref(date?: string): string {
  if (!date) return SERVICE_DISPATCH_HREF;
  return SERVICE_DISPATCH_HREF + "?date=" + encodeURIComponent(date);
}

export type ServiceNavItem = {
  href: string;
  label: string;
  badge?: "unassigned";
};

export const SERVICE_NAV: ServiceNavItem[] = [
  { href: SERVICE_DASHBOARD_HREF, label: "Dashboard" },
  { href: SERVICE_DISPATCH_HREF, label: "Dispatch", badge: "unassigned" },
  { href: SERVICE_CUSTOMERS_HREF, label: "Customers" },
  { href: SERVICE_JOBS_HREF, label: "Jobs" },
  { href: SERVICE_ESTIMATES_HREF, label: "Estimates" },
  { href: SERVICE_INVOICES_HREF, label: "Invoices" },
  { href: SERVICE_PRICEBOOK_HREF, label: "Pricebook" },
  { href: SERVICE_REPORTS_HREF, label: "Reports" },
  { href: SERVICE_IMPORT_HREF, label: "Import" },
  { href: SERVICE_SETTINGS_HREF, label: "Settings" },
];

export function serviceNavActive(pathname: string, href: string): boolean {
  const path = String(pathname || "");
  if (href === SERVICE_HREF || href === SERVICE_DASHBOARD_HREF) {
    return path === SERVICE_HREF || path === SERVICE_HREF + "/";
  }
  return path === href || path.indexOf(href + "/") === 0;
}
