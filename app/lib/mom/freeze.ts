import type { MomFrozenKpis, MomHighlight, MomKpiCard, MomSection } from "./types";
import { num, numOrNull } from "./format";

function card(key: string, label: string, value: unknown, format: MomKpiCard["format"], group: string): MomKpiCard {
  return {
    key: key,
    label: label,
    value: format === "weeks" || format === "pct" ? numOrNull(value) : num(value),
    format: format,
    group: group,
  };
}

function highlight(name: unknown, value: unknown, format: MomHighlight["format"]): MomHighlight | null {
  const label = String(name == null ? "" : name).trim();
  if (!label) return null;
  return { name: label, value: num(value), format: format };
}

function firstN(rows: MomHighlight[], n: number) {
  return rows.slice(0, n);
}

export function freezeArKpis(openData: any, paidData: any): MomFrozenKpis {
  const open = (openData && openData.kpis) || {};
  const paid = (paidData && paidData.kpis) || {};
  const overdueRows = Array.isArray(openData && openData.overdue) ? openData.overdue : [];
  const highlights: MomHighlight[] = [];
  for (let i = 0; i < overdueRows.length; i++) {
    const row = highlight(overdueRows[i] && overdueRows[i].name, overdueRows[i] && overdueRows[i].total, "money");
    if (row) highlights.push(row);
  }
  return {
    version: 1,
    asOf: null,
    cards: [
      card("openBalance", "Balance due", open.balance, "money", "Open AR"),
      card("openInvoices", "Open invoices", open.invoices, "count", "Open AR"),
      card("openDiscount", "Potential discount", open.discount, "money", "Open AR"),
      card("overdueInvoices", "Overdue invoices", open.overdueInvoices, "count", "Open AR"),
      card("overdueAmt", "Overdue $", open.overdueAmt, "money", "Open AR"),
      card("overduePct", "% overdue", open.overduePct, "pct", "Open AR"),
      card("paidInvoices", "Paid invoices", paid.invoices, "count", "Paid AR"),
      card("paidAmt", "Paid $", paid.paid, "money", "Paid AR"),
      card("onTimePct", "On-time %", paid.onTimePct, "pct", "Paid AR"),
      card("paidDiscount", "Discount taken", paid.discount, "money", "Paid AR"),
      card("dpo", "DPO", paid.dpo, "count", "Paid AR"),
    ],
    highlights: firstN(highlights, 8),
  };
}

export function freezeApKpis(openData: any, paidData: any): MomFrozenKpis {
  const open = (openData && openData.kpis) || {};
  const paid = (paidData && paidData.kpis) || {};
  const overdueRows = Array.isArray(openData && openData.overdue) ? openData.overdue : [];
  const highlights: MomHighlight[] = [];
  for (let i = 0; i < overdueRows.length; i++) {
    const row = highlight(overdueRows[i] && overdueRows[i].name, overdueRows[i] && overdueRows[i].total, "money");
    if (row) highlights.push(row);
  }
  return {
    version: 1,
    asOf: null,
    cards: [
      card("openBalance", "Balance due", open.balance, "money", "Open AP"),
      card("openInvoices", "Open invoices", open.invoices, "count", "Open AP"),
      card("openDiscount", "Open discount $", open.discount, "money", "Open AP"),
      card("overdueInvoices", "Overdue invoices", open.overdueInvoices, "count", "Open AP"),
      card("overdueAmt", "Overdue $", open.overdueAmt, "money", "Open AP"),
      card("overduePct", "% overdue", open.overduePct, "pct", "Open AP"),
      card("payments", "Payments", paid.payments, "count", "AP Payments"),
      // paidAmt is whatever /api/ap/paid returned at capture time. After the
      // AP check-register fix that is one amount per check; older snapshots
      // may still hold the inflated SUM(payment_amount) and are not rewritten.
      card("paidAmt", "Paid $", paid.paid, "money", "AP Payments"),
      card("paidDiscount", "Discount taken", paid.discount, "money", "AP Payments"),
      card("dso", "Average days to pay", paid.dso, "count", "AP Payments"),
    ],
    highlights: firstN(highlights, 8),
  };
}

export function freezeInventoryKpis(overview: any, value: any, lacking: any): MomFrozenKpis {
  const ov = (overview && overview.kpis) || {};
  const val = (value && value.kpis) || {};
  const short = (lacking && lacking.kpis) || {};
  const vendorRows = Array.isArray(lacking && lacking.vendorShort) ? lacking.vendorShort : [];
  const highlights: MomHighlight[] = [];
  for (let i = 0; i < vendorRows.length; i++) {
    const row = highlight(vendorRows[i] && vendorRows[i].label, vendorRows[i] && vendorRows[i].value, "money");
    if (row) highlights.push(row);
  }
  const asOf = String((overview && overview.asOf) || (value && value.asOf) || (lacking && lacking.asOf) || "").trim() || null;
  return {
    version: 1,
    asOf: asOf,
    cards: [
      card("totalValue", "Total value", ov.totalValue, "money", "On hand"),
      card("productCount", "Products", ov.productCount, "count", "On hand"),
      card("totalOnHand", "Total on hand", ov.totalOnHand, "qty", "On hand"),
      card("avgWeeklyDemand", "Avg weekly demand", val.avgWeeklyDemand, "qty", "Demand"),
      card("peakWeeklyDemand", "Peak weekly demand", val.peakWeeklyDemand, "qty", "Demand"),
      card("atRiskSkus", "SKUs at risk", short.atRiskSkus, "count", "Shorts"),
      card("shortValue", "Short $", short.shortValue, "money", "Shorts"),
      card("shortQty", "Units short", short.shortQty, "qty", "Shorts"),
      card("aItemWeeksCover", "A-item weeks of cover", short.aItemWeeksCover, "weeks", "Shorts"),
    ],
    highlights: firstN(highlights, 8),
  };
}

export function freezeSectionKpis(section: MomSection, payloads: { open?: any; paid?: any; overview?: any; value?: any; lacking?: any }) {
  if (section === "ar") return freezeArKpis(payloads.open, payloads.paid);
  if (section === "ap") return freezeApKpis(payloads.open, payloads.paid);
  return freezeInventoryKpis(payloads.overview, payloads.value, payloads.lacking);
}
