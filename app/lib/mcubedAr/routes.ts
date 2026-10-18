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

export function arInvoicePdfHref(invoiceId: string): string {
  const id = String(invoiceId || "").trim();
  return arApiPath("invoices/" + encodeURIComponent(id) + "/pdf");
}

export function isMcubedArPath(pathname: string): boolean {
  const path = String(pathname || "");
  return path === MCUBED_AR_HREF || path.indexOf(MCUBED_AR_HREF + "/") === 0;
}
