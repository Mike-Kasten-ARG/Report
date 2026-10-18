/**
 * Ask Mike drawer subtitle — Demo/scope line without broken "salesman all".
 */

import {
  DEMO_COMPANY_NAME,
  overlayCustomerName,
  overlayProductLineAlias,
  overlaySalesmanQueryValue,
  overlaySku,
  overlayVendorName,
} from "../demo/overlay";
import { resolveClientDemoMode } from "../demo/sessionFlag";
import { isWhyDownContext, type WhyDownContext } from "../bi/whyDown";

/** Cookie/session gate used by the Ask Mike header. Cookie `1`/`0` wins over a stale JWT. */
export function askMikeDemoEnabled(input: {
  isMaster?: boolean;
  sessionDemoMode?: boolean;
  hint?: boolean;
  cookieValue?: string | null;
  pending?: boolean;
}): boolean {
  return resolveClientDemoMode({
    isMaster: !!input.isMaster,
    sessionDemoMode: !!input.sessionDemoMode,
    hint: !!input.hint,
    cookieValue: input.cookieValue,
    pending: !!input.pending,
  });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function isAll(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  return !text || text.toLowerCase() === "all" || text.toLowerCase() === "unknown";
}

function monthBit(month: string) {
  const n = parseInt(month, 10);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return MONTHS[n - 1];
  return month;
}

function whySalesmanLabel(why: WhyDownContext | null, demoMode: boolean) {
  if (!why) return "";
  if (why.entityKind === "salesman") {
    const named = String(why.entityName || "").trim();
    if (named && !isAll(named)) return demoMode ? overlaySalesmanQueryValue(named) : named;
    const id = String(why.entityId || why.salesman || "").trim();
    if (id && !isAll(id)) return demoMode ? overlaySalesmanQueryValue(id) : id;
  }
  const salesman = String(why.salesman || "").trim();
  if (salesman && !isAll(salesman)) return demoMode ? overlaySalesmanQueryValue(salesman) : salesman;
  return "";
}

export function formatAskMikeScopeNote(input: {
  surface?: string | null;
  contextNote?: string | null;
  demoMode?: boolean;
  year?: string | null;
  month?: string | null;
  salesman?: string | null;
  branch?: string | null;
  productLine?: string | null;
  priceGroup?: string | null;
  customer?: string | null;
  vendor?: string | null;
  product?: string | null;
  whyDownContext?: unknown;
}): string {
  const surface = String(input.surface || "").trim();
  const contextNote = String(input.contextNote || "").trim();
  if (surface === "collections") {
    return (contextNote || "Ask Mike Collections") + " · live tenant AR, letters, PTP, and follow-ups";
  }
  if (surface === "crm") {
    return (contextNote || "Ask Mike CRM") + " · live tenant accounts, pipeline, quotes, and audit";
  }

  const why = isWhyDownContext(input.whyDownContext) ? input.whyDownContext : null;
  const bits: string[] = [];
  bits.push(input.demoMode ? DEMO_COMPANY_NAME : "Tenant data");

  const year = String(input.year || "").trim();
  const month = String(input.month || "").trim();
  if (!isAll(year)) bits.push(year);
  if (!isAll(month)) bits.push(monthBit(month));

  const sidebarSalesman = String(input.salesman || "").trim();
  const salesman = !isAll(sidebarSalesman)
    ? input.demoMode
      ? overlaySalesmanQueryValue(sidebarSalesman)
      : sidebarSalesman
    : whySalesmanLabel(why, !!input.demoMode);
  if (salesman && !isAll(salesman)) bits.push(salesman);

  const branch = String(input.branch || "").trim();
  if (!isAll(branch)) bits.push(branch);

  const productLine = String(input.productLine || "").trim();
  if (!isAll(productLine)) bits.push(input.demoMode ? overlayProductLineAlias(productLine) : productLine);

  const priceGroup = String(input.priceGroup || "").trim();
  if (!isAll(priceGroup)) bits.push(input.demoMode ? overlayProductLineAlias(priceGroup) : priceGroup);

  const customer = String(input.customer || "").trim();
  if (customer && !isAll(customer)) {
    bits.push(input.demoMode && !/^\d+$/.test(customer) ? overlayCustomerName(customer) : customer);
  }

  const vendor = String(input.vendor || "").trim();
  if (vendor && !isAll(vendor)) bits.push(input.demoMode ? overlayVendorName(vendor) : vendor);

  const product = String(input.product || "").trim();
  if (product && !isAll(product)) bits.push(input.demoMode ? overlaySku(product) : product);

  if (why && why.entityKind === "customer") {
    const named = String(why.entityName || why.entityId || why.customer || "").trim();
    if (named && !isAll(named) && bits.indexOf(named) < 0) bits.push(named);
  }

  return bits.join(" · ");
}
