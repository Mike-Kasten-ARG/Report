import { ASK_MIKE_ADMIN_AR_HREF, askMikeAdminApiHref } from "../auth/askMikeAdmin";

export const MCUBED_AR_HREF = ASK_MIKE_ADMIN_AR_HREF;
export const MCUBED_AR_API = askMikeAdminApiHref("ar");
export const MCUBED_AR_PAGE_TITLE = "Accounts Receivable";

export const MCUBED_AR_TABS = ["bank", "payables", "invoices", "templates"] as const;
export type McubedArTab = (typeof MCUBED_AR_TABS)[number];

export function isMcubedArTab(value: string | null | undefined): value is McubedArTab {
  const v = String(value || "");
  for (let i = 0; i < MCUBED_AR_TABS.length; i++) {
    if (MCUBED_AR_TABS[i] === v) return true;
  }
  return false;
}

export function mcubedArHref(tab?: McubedArTab): string {
  if (!tab || tab === "bank") return MCUBED_AR_HREF;
  return MCUBED_AR_HREF + "?tab=" + encodeURIComponent(tab);
}

export function arApiPath(segment: string): string {
  const extra = String(segment || "").replace(/^\/+/, "");
  return extra ? MCUBED_AR_API + "/" + extra : MCUBED_AR_API;
}

/** GET /api/admin/ar/invoices/:id/pdf — #396, cookie auth, application/pdf. */
export function arInvoicePdfHref(invoiceId: string): string {
  const id = String(invoiceId || "").trim();
  return arApiPath("invoices/" + encodeURIComponent(id) + "/pdf");
}

/** POST /api/admin/ar/invoices/:id/send — #396, cookie auth, `{ email }`. */
export function arInvoiceSendPath(invoiceId: string): string {
  const id = String(invoiceId || "").trim();
  return arApiPath("invoices/" + encodeURIComponent(id) + "/send");
}

/** POST /api/admin/ar/run — #396, cookie auth. Append `?dryRun=1` for preview. */
export function arRunPath(dryRun?: boolean): string {
  return dryRun ? arApiPath("run?dryRun=1") : arApiPath("run");
}

export function isMcubedArPath(pathname: string): boolean {
  const path = String(pathname || "");
  return path === MCUBED_AR_HREF || path.indexOf(MCUBED_AR_HREF + "/") === 0;
}
