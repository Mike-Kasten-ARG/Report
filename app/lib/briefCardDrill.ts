/**
 * Morning Brief card → Invoice Dash / Mike's 360 / Ask Mike "why".
 *
 * Chrome-only: no extra fetches. First paint still uses /api/executive-overview/core.
 * Filters come from the sidebar URL (year/month/salesman/branch/productLine + entity ids).
 *
 * | Card | Click-through dash | 360 when a matching filter is set | Ask why |
 * |---|---|---|---|
 * | Mike Says / health | Morning Brief (stay) / Invoice Overview | Customer, Product, Salesman, Product Line, Vendor | Why is the company {health} this morning? |
 * | Exception: YTD / sales mix | Invoice Overview | same as sales | Why does the Brief flag this exception? |
 * | Exception: sales grade / MoM | Sales Scorecard | Salesman 360 | Why is the sales grade slipping? |
 * | Exception: overdue AR | AR Open (overdue) | Customer 360, else Salesman 360 | Why is overdue AR this high? |
 * | Exception: inventory shorts | Inventory Shorts | Product / Product Line / Vendor 360 | Why are inventory shorts flashing? |
 * | Exception: fill / backorders | Operations Overview / Backorders | Salesman / Product Line 360 | Why is fill/backorder off? |
 * | Exception: aged open orders | Open Orders | Customer / Salesman 360 | Why are open orders aging? |
 * | Exception: expiring quotes | Open Quotes | Customer / Salesman 360 | Why are quotes expiring? |
 * | Exception: late inbound POs | Purchasing late inbound | Vendor 360 | Why are inbound POs late? |
 * | Forecasts | existing prediction href | same family as the forecast | Ask why (Predict mode) |
 * | Current AR / working capital | AR Open | Customer 360, else Salesman 360 | Why is AR / working capital this size? |
 * | Current AP | AP Open | Vendor 360 | Why is open AP this size? |
 * | Inventory value | Inventory Value | Product / Product Line / Vendor 360 | Why is inventory valued here? |
 * | Yesterday / this week / last week / MTD / LMTD / YTD / LYTD | Invoice Overview, or Invoice drilldown when customer/product is set | Customer → Product → Salesman → Product Line 360 | Why are {window} invoice sales …? |
 */

import {
  WHY_DOWN_CHIP_LABEL,
  WHY_DOWN_QUESTION,
  whyDownContextFromFilters,
  whyDownIsDown,
  type WhyDownContext,
} from "./bi/whyDown";
import { dashHref } from "./dashHref";
import { customer360Id } from "./mikes360/customerHref";
import {
  MIKES_360_LABELS,
  mikes360Href,
  singleProductLine,
  type Mikes360HrefFilters,
  type Mikes360HrefKind,
} from "./mikes360/href";

export type BriefDrillFilters = Mikes360HrefFilters;

export type BriefCardFamily =
  | "sales"
  | "ar"
  | "ap"
  | "inventory"
  | "ops"
  | "orders"
  | "quotes"
  | "purchasing"
  | "scorecard"
  | "health";

export type BriefCardId =
  | "mike-says"
  | "ar"
  | "ap"
  | "inventory"
  | "working-capital"
  | "yesterday"
  | "this-week"
  | "last-week"
  | "mtd"
  | "lmtd"
  | "ytd"
  | "lytd"
  | "exception"
  | "prediction";

export type Brief360Link = {
  href: string;
  label: string;
  kind: Mikes360HrefKind;
};

export type BriefFollowUp = {
  label: string;
  question: string;
};

export type BriefCardDrill = {
  id: string;
  family: BriefCardFamily;
  dashHref: string;
  dashLabel: string;
  mike360: Brief360Link | null;
  whyQuestion: string;
  whyLabel: string;
  whyDownContext?: WhyDownContext | null;
  predict?: boolean;
};

export type BriefCardSnapshot = {
  dashHref?: string;
  dashLabel?: string;
  health?: string;
  yesterday?: number | null;
  thisWeek?: number | null;
  lastWeek?: number | null;
  mtd?: number | null;
  lmtd?: number | null;
  ytd?: number | null;
  lytd?: number | null;
  ar?: number | null;
  arOverdue?: number | null;
  ap?: number | null;
  inventoryValue?: number | null;
  workingCapital?: number | null;
  exception?: { id?: string; title?: string; metric?: string; why?: string; href?: string } | null;
  prediction?: { forecast?: string; action?: string; href?: string; typeLabel?: string } | null;
  momDelta?: number | null;
  monthScore?: number | null;
  priorMonthScore?: number | null;
};

/** Static map for PR / docs. Runtime hrefs still apply live sidebar filters. */
export const BRIEF_CARD_DRILL_DOCS = [
  {
    card: "Mike Says",
    dash: "Invoice Overview",
    mike360: "Customer, Product, Salesman, Product Line, or Vendor 360 when that filter is set",
    askWhy: "Why is the company {health} this morning on the Morning Brief?",
  },
  {
    card: "Exception · YTD / sales mix",
    dash: "Invoice Overview",
    mike360: "Same as sales cards",
    askWhy: "Why does the Morning Brief flag this sales exception?",
  },
  {
    card: "Exception · sales grade / MoM",
    dash: "Sales Scorecard",
    mike360: "Salesman 360 when salesman is set",
    askWhy: "Why is the sales grade slipping?",
  },
  {
    card: "Exception · overdue AR",
    dash: "AR Open (overdue=1)",
    mike360: "Customer 360, else Salesman 360",
    askWhy: "Why is overdue AR this high?",
  },
  {
    card: "Exception · inventory shorts",
    dash: "Inventory Shorts",
    mike360: "Product, Product Line, or Vendor 360",
    askWhy: "Why are inventory shorts flashing?",
  },
  {
    card: "Exception · fill rate",
    dash: "Operations Overview",
    mike360: "Salesman or Product Line 360",
    askWhy: "Why is fill rate off?",
  },
  {
    card: "Exception · backorders",
    dash: "Operations Backorders",
    mike360: "Salesman or Product Line 360",
    askWhy: "Why are backorders elevated?",
  },
  {
    card: "Exception · aged open orders",
    dash: "Open Orders",
    mike360: "Customer or Salesman 360",
    askWhy: "Why are open orders aging?",
  },
  {
    card: "Exception · expiring quotes",
    dash: "Open Quotes (14 days)",
    mike360: "Customer or Salesman 360",
    askWhy: "Why are quotes expiring?",
  },
  {
    card: "Exception · late inbound POs",
    dash: "Purchasing late inbound",
    mike360: "Vendor 360",
    askWhy: "Why are inbound POs late?",
  },
  {
    card: "Forecasts",
    dash: "The prediction's existing dash href",
    mike360: "Same family as the forecast",
    askWhy: "Ask why in Predict mode",
  },
  {
    card: "Current AR / AR + Inv − AP",
    dash: "AR Open",
    mike360: "Customer 360, else Salesman 360",
    askWhy: "Why is AR / working capital this size?",
  },
  {
    card: "Current AP",
    dash: "AP Open",
    mike360: "Vendor 360",
    askWhy: "Why is open AP this size?",
  },
  {
    card: "Inventory value",
    dash: "Inventory Value",
    mike360: "Product, Product Line, or Vendor 360",
    askWhy: "Why is inventory valued here?",
  },
  {
    card: "Yesterday / this week / last week / MTD / LMTD / YTD / LYTD",
    dash: "Invoice Overview; Invoice drilldown when customer or product is set",
    mike360: "Customer → Product → Salesman → Product Line 360",
    askWhy: "Why are {window} invoice sales … versus the matching prior window?",
  },
] as const;

function clean(value: string | number | null | undefined) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return "";
  const lower = text.toLowerCase();
  if (lower === "all" || lower === "unknown") return "";
  return text;
}

export function chromeFilters(filters?: BriefDrillFilters | null) {
  const src = filters || {};
  return {
    year: src.year,
    month: src.month,
    salesman: src.salesman,
    branch: src.branch,
    productLine: src.productLine,
    priceGroup: src.priceGroup,
  };
}

export function moneyLabel(n: number | null | undefined) {
  if (n == null || !Number.isFinite(Number(n))) return "";
  const v = Number(n);
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(0) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function briefScopeBits(filters?: BriefDrillFilters | null) {
  const src = filters || {};
  const bits: string[] = [];
  const customer = customer360Id(src.customer);
  const product = clean(src.product);
  const salesman = clean(src.salesman);
  const productLine = singleProductLine(src.productLine);
  const vendor = clean(src.vendor);
  const branch = clean(src.branch);
  if (customer) bits.push("customer " + customer);
  if (product) bits.push("product " + product);
  if (salesman) bits.push("salesman " + salesman);
  if (productLine) bits.push("product line " + productLine);
  if (vendor) bits.push("vendor " + vendor);
  if (branch) bits.push("branch " + branch);
  return bits;
}

export function scopedNoun(noun: string, filters?: BriefDrillFilters | null) {
  const bits = briefScopeBits(filters);
  if (!bits.length) return noun;
  return noun + " for " + bits.join(", ");
}

function link360(kind: Mikes360HrefKind, entity: string, filters?: BriefDrillFilters | null): Brief360Link {
  return {
    kind: kind,
    label: MIKES_360_LABELS[kind],
    href: mikes360Href(kind, entity, filters),
  };
}

/**
 * Pick the most specific 360 for this card family from sidebar filters.
 * Does not invent an entity — empty filters return null (chooser would not help from Brief).
 */
export function pickBrief360(filters?: BriefDrillFilters | null, family: BriefCardFamily = "sales"): Brief360Link | null {
  const src = filters || {};
  const customer = customer360Id(src.customer);
  const vendor = clean(src.vendor);
  const product = clean(src.product);
  const salesman = clean(src.salesman);
  const productLine = singleProductLine(src.productLine);

  if (family === "ap" || family === "purchasing") {
    return vendor ? link360("vendor", vendor, src) : null;
  }
  if (family === "inventory") {
    if (product) return link360("product", product, src);
    if (productLine) return link360("product-line", productLine, src);
    if (vendor) return link360("vendor", vendor, src);
    return null;
  }
  if (family === "ar") {
    if (customer) return link360("customer", customer, src);
    if (salesman) return link360("salesman", salesman, src);
    return null;
  }
  if (customer) return link360("customer", customer, src);
  if (product) return link360("product", product, src);
  if (salesman) return link360("salesman", salesman, src);
  if (productLine) return link360("product-line", productLine, src);
  if (family === "health" && vendor) return link360("vendor", vendor, src);
  return null;
}

/** Sales cards: Invoice Overview, or invoice drilldown when a customer/SKU is already selected. */
export function salesInvoiceHref(filters?: BriefDrillFilters | null) {
  const chrome = chromeFilters(filters);
  const customer = customer360Id(filters && filters.customer);
  const product = clean(filters && filters.product);
  if (customer) {
    return dashHref("/invoice-dash/drilldown", chrome, { metric: "invoices", cust: customer });
  }
  if (product) {
    return dashHref("/invoice-dash/drilldown", chrome, { metric: "lines", product: product });
  }
  return dashHref("/invoice-dash/overview", chrome, undefined);
}

export function exceptionFamily(exceptionId?: string | null): BriefCardFamily {
  const id = String(exceptionId || "");
  if (id === "sales-grade" || id === "sales-mom") return "scorecard";
  if (id === "ar-overdue") return "ar";
  if (id === "inventory-shorts") return "inventory";
  if (id === "ops-fill" || id === "ops-backorders") return "ops";
  if (id === "open-orders") return "orders";
  if (id === "quotes") return "quotes";
  if (id === "purchasing-late") return "purchasing";
  return "sales";
}

function withMoney(question: string, amount: number | null | undefined, prior?: { label: string; value: number | null | undefined }) {
  const current = moneyLabel(amount);
  const vs = prior ? moneyLabel(prior.value) : "";
  if (current && vs && prior) {
    return question + " " + current + " versus " + prior.label + " " + vs + " on the Morning Brief?";
  }
  if (current) return question + " " + current + " on the Morning Brief?";
  return question + " on the Morning Brief?";
}

function defaultDash(id: BriefCardId, filters?: BriefDrillFilters | null, snap?: BriefCardSnapshot | null) {
  if (snap && snap.dashHref) return { href: snap.dashHref, label: snap.dashLabel || "Open dash" };
  const chrome = chromeFilters(filters);
  if (id === "ar" || id === "working-capital") {
    const customer = customer360Id(filters && filters.customer);
    return {
      href: dashHref("/ar-ap-dash/open", chrome, customer ? { customer: customer } : undefined),
      label: "AR Open",
    };
  }
  if (id === "ap") {
    const vendor = clean(filters && filters.vendor);
    return {
      href: dashHref("/ar-ap-dash/ap-open", chrome, vendor ? { vendor: vendor } : undefined),
      label: "AP Open",
    };
  }
  if (id === "inventory") {
    const product = clean(filters && filters.product);
    return {
      href: dashHref("/inventory-dash/value", chrome, product ? { prod: product } : undefined),
      label: "Inventory Value",
    };
  }
  if (id === "mike-says") return { href: salesInvoiceHref(filters), label: "Invoice Overview" };
  if (id === "exception" && snap && snap.exception && snap.exception.href) {
    return { href: snap.exception.href, label: snap.exception.title || "Open dash" };
  }
  if (id === "prediction" && snap && snap.prediction && snap.prediction.href) {
    return { href: snap.prediction.href, label: snap.prediction.action || "Open dash" };
  }
  return { href: salesInvoiceHref(filters), label: "Invoice Overview" };
}

function familyFor(id: BriefCardId, snap?: BriefCardSnapshot | null): BriefCardFamily {
  if (id === "ar" || id === "working-capital") return "ar";
  if (id === "ap") return "ap";
  if (id === "inventory") return "inventory";
  if (id === "mike-says") return "health";
  if (id === "exception") return exceptionFamily(snap && snap.exception && snap.exception.id);
  if (id === "prediction") return "health";
  return "sales";
}

function whyFor(id: BriefCardId, filters?: BriefDrillFilters | null, snap?: BriefCardSnapshot | null) {
  const src = snap || {};
  if (id === "mike-says") {
    const health = String(src.health || "this healthy").trim();
    return "Why is " + scopedNoun("the company", filters) + " " + health + " this morning on the Morning Brief?";
  }
  if (id === "yesterday") {
    return withMoney("Why were " + scopedNoun("yesterday's invoice sales", filters), src.yesterday);
  }
  if (id === "this-week") {
    return withMoney("Why are " + scopedNoun("this week's invoice sales", filters), src.thisWeek, {
      label: "last week",
      value: src.lastWeek,
    });
  }
  if (id === "last-week") {
    return withMoney("Why were " + scopedNoun("last week's invoice sales", filters), src.lastWeek);
  }
  if (id === "mtd") {
    return withMoney("Why are " + scopedNoun("MTD invoice sales", filters), src.mtd, {
      label: "LMTD",
      value: src.lmtd,
    });
  }
  if (id === "lmtd") {
    return withMoney("Why were " + scopedNoun("LMTD invoice sales", filters), src.lmtd);
  }
  if (id === "ytd") {
    return withMoney("Why are " + scopedNoun("YTD invoice sales", filters), src.ytd, {
      label: "LYTD",
      value: src.lytd,
    });
  }
  if (id === "lytd") {
    return withMoney("Why were " + scopedNoun("LYTD invoice sales", filters), src.lytd);
  }
  if (id === "ar") {
    const overdue = moneyLabel(src.arOverdue);
    const base = withMoney("Why is " + scopedNoun("current AR", filters), src.ar);
    return overdue ? base.replace(/ on the Morning Brief\?$/, " with " + overdue + " overdue on the Morning Brief?") : base;
  }
  if (id === "ap") {
    return withMoney("Why is " + scopedNoun("current AP", filters), src.ap);
  }
  if (id === "inventory") {
    return withMoney("Why is " + scopedNoun("inventory value", filters), src.inventoryValue);
  }
  if (id === "working-capital") {
    return withMoney("Why is " + scopedNoun("working capital (AR + inventory − AP)", filters), src.workingCapital);
  }
  if (id === "exception" && src.exception) {
    const title = String(src.exception.title || "this exception").trim();
    const metric = String(src.exception.metric || "").trim();
    const why = String(src.exception.why || "").trim();
    let q = "Why does the Morning Brief flag " + title;
    if (metric) q += " (" + metric + ")";
    q += " for " + (briefScopeBits(filters).join(", ") || "the company");
    if (why) q += "? " + why;
    else q += "?";
    return q;
  }
  if (id === "prediction" && src.prediction) {
    const forecast = String(src.prediction.forecast || src.prediction.typeLabel || "this forecast").trim();
    return "Why does the Morning Brief forecast this: " + forecast;
  }
  return "Why is this Morning Brief number what it is?";
}

export function briefWhyDownContext(
  id: BriefCardId,
  filters?: BriefDrillFilters | null,
  snap?: BriefCardSnapshot | null
): WhyDownContext | null {
  const src = snap || {};
  if (id === "mtd") {
    if (!whyDownIsDown({ current: src.mtd, prior: src.lmtd })) return null;
    return whyDownContextFromFilters("brief", "invoice_sales", "mom", filters, {
      label: "MTD invoice sales",
      current: src.mtd,
      prior: src.lmtd,
      currentLabel: "MTD",
      priorLabel: "LMTD",
    });
  }
  if (id === "ytd") {
    if (!whyDownIsDown({ current: src.ytd, prior: src.lytd })) return null;
    return whyDownContextFromFilters("brief", "invoice_sales", "yoy", filters, {
      label: "YTD invoice sales",
      current: src.ytd,
      prior: src.lytd,
      currentLabel: "YTD",
      priorLabel: "LYTD",
    });
  }
  if (id === "exception" && src.exception) {
    const exId = String(src.exception.id || "");
    if (exId !== "sales-mom" && exId !== "sales-grade") return null;
    const delta =
      src.momDelta != null && Number.isFinite(Number(src.momDelta)) ? Number(src.momDelta) : -1;
    if (!whyDownIsDown({ current: src.monthScore, prior: src.priorMonthScore, delta: delta })) return null;
    return whyDownContextFromFilters("brief", "sales_grade", "mom", filters, {
      label: String(src.exception.title || "Sales grade").trim() || "Sales grade",
      current: src.monthScore,
      prior: src.priorMonthScore,
      delta: delta,
    });
  }
  if (id === "mike-says") {
    if (
      !whyDownIsDown({
        current: src.monthScore,
        prior: src.priorMonthScore,
        delta: src.momDelta,
      })
    ) {
      return null;
    }
    return whyDownContextFromFilters("brief", "sales_grade", "mom", filters, {
      label: "Sales grade",
      current: src.monthScore,
      prior: src.priorMonthScore,
      delta: src.momDelta,
    });
  }
  return null;
}

export function briefCardDrill(
  id: BriefCardId,
  filters?: BriefDrillFilters | null,
  snap?: BriefCardSnapshot | null
): BriefCardDrill {
  const family = familyFor(id, snap);
  const dash = defaultDash(id, filters, snap);
  const whyDown = briefWhyDownContext(id, filters, snap);
  return {
    id: id,
    family: family,
    dashHref: dash.href,
    dashLabel: dash.label,
    mike360: pickBrief360(filters, family),
    whyQuestion: whyDown ? WHY_DOWN_QUESTION : whyFor(id, filters, snap),
    whyLabel: whyDown ? WHY_DOWN_CHIP_LABEL : "Ask why",
    whyDownContext: whyDown,
    predict: id === "prediction",
  };
}

export function briefHealthFollowUps(filters?: BriefDrillFilters | null, snap?: BriefCardSnapshot | null): BriefFollowUp[] {
  const src = snap || {};
  const out: BriefFollowUp[] = [
    {
      label: "Why this health",
      question: whyFor("mike-says", filters, src),
    },
    {
      label: "Why this week",
      question: whyFor("this-week", filters, src),
    },
    {
      label: "Why YTD",
      question: whyFor("ytd", filters, src),
    },
  ];
  const entity = pickBrief360(filters, "health");
  if (entity) {
    const name = briefScopeBits(filters)[0] || entity.label;
    out.push({
      label: entity.label,
      question: "How healthy is " + name + " and what should I do next?",
    });
  }
  return out;
}

export function filtersFromBriefQuery(query: {
  year?: string;
  month?: string;
  salesman?: string;
  branch?: string;
  productLine?: string;
  priceGroup?: string;
  customer?: string;
  vendor?: string;
  product?: string;
}): BriefDrillFilters {
  return {
    year: query.year || null,
    month: query.month || null,
    salesman: query.salesman || null,
    branch: query.branch || null,
    productLine: query.productLine || null,
    priceGroup: query.priceGroup || null,
    customer: query.customer || null,
    vendor: query.vendor || null,
    product: query.product || null,
  };
}
