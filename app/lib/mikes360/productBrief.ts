import { formatMorningBriefText, sanitizePolishedHeadline } from "../executiveExceptions";
import { formatMoneyCompact } from "../format/display";
import { customerLetterGrade } from "./customerBrief";

export type Product360Source = { label: string; href: string; metric?: string };

export type Product360Action = { label: string; href: string };

export type Product360Risk = {
  id: string;
  severity: "critical" | "high" | "watch";
  title: string;
  metric: string;
  why: string;
  href: string;
};

export type Product360FollowUp = { label: string; question: string };

export type Product360Brief = {
  health: string;
  headline: string;
  drivers: string[];
  risks: Product360Risk[];
  actions: Product360Action[];
  followUps: Product360FollowUp[];
  text: string;
};

export type Product360Snap = {
  name: string;
  product: string;
  productLine: string;
  priceGroup: string;
  vendor: string;
  letter: string;
  ytd: number;
  lytd: number;
  growthPct: number | null;
  gp: number;
  gpLy: number;
  gpPct: number | null;
  invoices: number;
  units: number;
  customers: number;
  inventoryValue: number;
  onHand: number | null;
  gmroi: number | null;
  turns: number | null;
  shortValue: number;
  shortQty: number;
  returnSales: number;
  returnPct: number | null;
  openOrderSales: number;
  openOrders: number;
  hrefs: {
    invoices: string;
    topProducts: string;
    margin: string;
    inventory: string;
    gmroi: string;
    shorts: string;
    returns: string;
    orders: string;
  };
};

function compact(n: number) {
  return formatMoneyCompact(n, "$0");
}

function countLabel(n: number) {
  return Math.round(Number(n) || 0).toLocaleString("en-US");
}

/** Sales-only grade for core load. Not a peer scorecard. */
export function productLetterFromSales(growthPct: number | null, gpPct: number | null, ytd: number) {
  if (!(ytd > 0) && (growthPct == null || !Number.isFinite(growthPct))) {
    return { letter: "—", label: "No billed sales in this window" };
  }
  let score = 55;
  if (growthPct != null && Number.isFinite(growthPct)) score += Math.max(-30, Math.min(30, growthPct));
  if (gpPct != null && Number.isFinite(gpPct)) score += Math.max(-20, Math.min(20, gpPct - 18));
  if (ytd <= 0) score -= 15;
  return customerLetterGrade(score);
}

function healthLabel(snap: Product360Snap, risks: Product360Risk[]) {
  const top = risks[0];
  if (top && top.severity === "critical") return "Strained";
  if (!risks.length && snap.ytd > 0 && (snap.growthPct == null || snap.growthPct >= 0)) return "Healthy";
  if (snap.ytd > 0 && (!top || top.severity === "watch")) return "Mixed";
  if (!risks.length) return "Healthy";
  return "Strained";
}

function severityFor(score: number): Product360Risk["severity"] {
  if (score >= 80) return "critical";
  if (score >= 55) return "high";
  return "watch";
}

function pushRisk(rows: Product360Risk[], row: Omit<Product360Risk, "severity"> & { weight: number }) {
  rows.push({
    id: row.id,
    severity: severityFor(row.weight),
    title: row.title,
    metric: row.metric,
    why: row.why,
    href: row.href,
  });
}

export function buildProduct360Risks(snap: Product360Snap): Product360Risk[] {
  const rows: Product360Risk[] = [];
  const hrefs = snap.hrefs;

  if (snap.growthPct != null && snap.growthPct <= -5 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "yoy",
      weight: Math.min(92, 50 + Math.abs(snap.growthPct) * 1.4),
      title: "YTD behind last year",
      metric:
        compact(snap.ytd) +
        " YTD · " +
        (snap.growthPct > 0 ? "+" : "") +
        snap.growthPct.toFixed(1) +
        "% vs LYTD " +
        compact(snap.lytd),
      why: "This SKU is behind the same span last year — check mix, price, and open orders before the gap hardens.",
      href: hrefs.invoices,
    });
  }

  if (snap.gpPct != null && snap.gpPct < 15 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "gp",
      weight: Math.min(78, 40 + (15 - snap.gpPct) * 2),
      title: "Thin GP%",
      metric: snap.gpPct.toFixed(1) + "% GP on " + compact(snap.ytd) + " YTD",
      why: "Volume without margin is a different story than a healthy SKU.",
      href: hrefs.margin,
    });
  }

  if (snap.shortValue > 0 || snap.shortQty > 0) {
    pushRisk(rows, {
      id: "shorts",
      weight: Math.min(95, 58 + Math.min(30, snap.shortValue / 2000)),
      title: "Inventory short",
      metric:
        compact(snap.shortValue) +
        " short" +
        (snap.shortQty ? " · " + countLabel(snap.shortQty) + " units vs 4-week cover" : ""),
      why: "Need is peak weekly demand × 4 cover weeks. Short stock is lost billed sales if demand holds.",
      href: hrefs.shorts,
    });
  } else if (snap.onHand != null && snap.onHand <= 0 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "zero-oh",
      weight: 72,
      title: "Zero on hand",
      metric: "OH " + countLabel(snap.onHand) + " · " + compact(snap.ytd) + " still billed YTD",
      why: "The SKU is selling with no extract on-hand — check POs, transfers, and shorts.",
      href: hrefs.inventory,
    });
  }

  if (snap.returnPct != null && snap.returnPct >= 8 && snap.returnSales > 0) {
    pushRisk(rows, {
      id: "returns",
      weight: Math.min(80, 36 + snap.returnPct * 2),
      title: "High returns",
      metric: compact(snap.returnSales) + " returned · " + snap.returnPct.toFixed(1) + "% of billed",
      why: "Return dollars on this SKU eat the billed year and show up on Returns Dash.",
      href: hrefs.returns,
    });
  }

  if (snap.inventoryValue > 0 && snap.turns != null && snap.turns < 1 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "turns",
      weight: Math.min(70, 34 + Math.min(20, (1 - snap.turns) * 20)),
      title: "Slow turns",
      metric:
        snap.turns.toFixed(1) +
        " turns · stock " +
        compact(snap.inventoryValue) +
        (snap.gmroi != null ? " · GMROI " + snap.gmroi.toFixed(1) : ""),
      why: "Inventory Dash GMROI/turns use the as-of extract plus the last 12 invoice weeks.",
      href: hrefs.gmroi,
    });
  }

  rows.sort(function (a, b) {
    const rank = { critical: 3, high: 2, watch: 1 };
    if (rank[b.severity] !== rank[a.severity]) return rank[b.severity] - rank[a.severity];
    return a.id < b.id ? -1 : 1;
  });
  return rows.slice(0, 5);
}

function pickPositive(snap: Product360Snap) {
  if (snap.growthPct != null && snap.growthPct >= 3 && snap.ytd > 0) {
    return "YTD sales " + compact(snap.ytd) + " are " + snap.growthPct.toFixed(1) + "% ahead of last year.";
  }
  if (snap.gpPct != null && snap.gpPct >= 20 && snap.ytd > 0) {
    return "GP% " + snap.gpPct.toFixed(1) + " on " + compact(snap.ytd) + " YTD.";
  }
  if (snap.ytd > 0) return "The SKU still has " + compact(snap.ytd) + " billed year to date.";
  return "No single fire on the exception list.";
}

function buildDrivers(snap: Product360Snap, risks: Product360Risk[]) {
  const drivers: string[] = [];
  const n = Math.min(2, risks.length);
  for (let i = 0; i < n; i++) {
    drivers.push(risks[i].metric ? risks[i].title + ": " + risks[i].metric : risks[i].why);
  }
  if (drivers.length < 2) drivers.push(pickPositive(snap));
  if (snap.growthPct != null && snap.ytd > 0 && drivers.length < 4) {
    const verb = snap.growthPct >= 0 ? "ahead of" : "behind";
    const line =
      "YTD sales " +
      compact(snap.ytd) +
      " are " +
      Math.abs(snap.growthPct).toFixed(1) +
      "% " +
      verb +
      " LYTD " +
      compact(snap.lytd) +
      ".";
    if (drivers.indexOf(line) < 0) drivers.push(line);
  }
  const unique: string[] = [];
  for (let i = 0; i < drivers.length; i++) {
    if (unique.indexOf(drivers[i]) < 0) unique.push(drivers[i]);
  }
  return unique.slice(0, 4);
}

function buildActions(snap: Product360Snap, risks: Product360Risk[]): Product360Action[] {
  const actions: Product360Action[] = [];
  const n = Math.min(3, risks.length);
  for (let i = 0; i < n; i++) {
    const row = risks[i];
    let label = row.title;
    if (row.id === "yoy") label = "Open invoices and check the YoY mix.";
    else if (row.id === "gp") label = "Review invoice margin on this SKU.";
    else if (row.id === "shorts" || row.id === "zero-oh") label = "Work inventory shorts and inbound.";
    else if (row.id === "returns") label = "Open return lines for this SKU.";
    else if (row.id === "turns") label = "Check GMROI and turns on Inventory Dash.";
    if (String(row.href || "").trim()) actions.push({ label: label, href: row.href });
  }
  if (!actions.length && String(snap.hrefs.inventory || "").trim()) {
    actions.push({ label: "Stay on billed mix, stock, and inbound for this SKU.", href: snap.hrefs.inventory });
  }
  while (actions.length < 3) {
    const extras: Product360Action[] = [
      { label: "Review recent invoices for " + (snap.name || snap.product) + ".", href: snap.hrefs.invoices },
      { label: "Check on-hand, GMROI, and shorts.", href: snap.hrefs.inventory },
      { label: "Open outstanding orders for this SKU.", href: snap.hrefs.orders },
    ];
    let next = extras[actions.length] || extras[0];
    if (!String(next.href || "").trim()) {
      next = extras[0];
      for (let e = 0; e < extras.length; e++) {
        if (String(extras[e].href || "").trim()) {
          let used = false;
          for (let i = 0; i < actions.length; i++) {
            if (actions[i].href === extras[e].href) used = true;
          }
          if (!used) {
            next = extras[e];
            break;
          }
        }
      }
    }
    if (!String(next.href || "").trim()) break;
    let found = false;
    for (let i = 0; i < actions.length; i++) {
      if (actions[i].href && actions[i].href === next.href) found = true;
    }
    if (!found) actions.push(next);
    else break;
  }
  return actions.slice(0, 3);
}

function defaultHeadline(snap: Product360Snap, risks: Product360Risk[], health: string) {
  const sku = snap.product || snap.name;
  const top = risks[0];
  if (top) return health + ". " + sku + " — biggest risk: " + (top.metric || top.why) + ".";
  return health + ". " + sku + " — " + pickPositive(snap);
}

export function buildProduct360FollowUps(snap: Product360Snap): Product360FollowUp[] {
  const name = snap.name || snap.product || "this product";
  const sku = snap.product || name;
  return [
    {
      label: "Sales vs last year",
      question: "What is YTD vs LYTD sales and GP% for product " + sku + " (" + name + ")?",
    },
    {
      label: "Inventory and shorts",
      question: "What is on-hand value, GMROI, and short $ for SKU " + sku + "?",
    },
    {
      label: "Orders and invoices",
      question: "How much is in open orders and recent invoices for product " + sku + "?",
    },
    {
      label: "What to do next",
      question: "How healthy is this product " + sku + " and what should I do next?",
    },
  ];
}

export function buildProduct360Brief(snap: Product360Snap): Product360Brief {
  const risks = buildProduct360Risks(snap);
  const health = healthLabel(snap, risks);
  const drivers = buildDrivers(snap, risks);
  const actions = buildActions(snap, risks);
  const headline = defaultHeadline(snap, risks, health);
  const followUps = buildProduct360FollowUps(snap);
  return {
    health: health,
    headline: headline,
    drivers: drivers,
    risks: risks,
    actions: actions,
    followUps: followUps,
    text: formatMorningBriefText({ health: health, headline: headline, drivers: drivers, actions: actions }),
  };
}

export function product360Prompt(snap: Product360Snap, brief: Product360Brief) {
  return (
    "You are Mike, the Ask Mike BI analyst for an electrical wholesale distributor. " +
    "Rewrite ONLY the SKU headline below. Keep the same facts and numbers. " +
    "Do not add metrics that are not in the facts. Do not invent drivers or actions.\n\n" +
    "Rules:\n" +
    "- Start with the health label: " +
    brief.health +
    ".\n" +
    "- One or two sentences, max 45 words.\n" +
    "- Plain text only. No markdown. No bullet list.\n" +
    "- Never mention sync gaps, extract freshness, or missing warehouses.\n\n" +
    "Headline to rewrite:\n" +
    brief.headline +
    "\n\nFacts (JSON):\n" +
    JSON.stringify(
      {
        product: snap.product,
        name: snap.name,
        health: brief.health,
        letter: snap.letter,
        ytd: snap.ytd,
        lytd: snap.lytd,
        growthPct: snap.growthPct,
        gp: snap.gp,
        gpPct: snap.gpPct,
        inventoryValue: snap.inventoryValue,
        shortValue: snap.shortValue,
        drivers: brief.drivers,
        risks: brief.risks.map(function (row) {
          return { id: row.id, title: row.title, metric: row.metric };
        }),
        actions: brief.actions.map(function (row) {
          return row.label;
        }),
      },
      null,
      2
    )
  );
}

export function reconcileProductStockWarning(
  brief: Product360Brief | null | undefined,
  opts: {
    onHand: number | null;
    ytd?: number;
    inventoryHref?: string;
    product?: string;
    hrefs?: Partial<Product360Snap["hrefs"]>;
  }
): Product360Brief | null {
  if (!brief) return null;
  const known = opts.onHand != null && Number.isFinite(Number(opts.onHand));
  const qty = known ? Number(opts.onHand) : null;
  const ytd = Number(opts.ytd) || 0;
  const stockout = qty != null && qty <= 0 && ytd > 0;
  const hadStockout = brief.risks.some(function (row) {
    return row.id === "zero-oh";
  });
  const mentionsStockout = /zero on hand|\bOH 0\b/i.test(
    brief.headline + " " + (brief.drivers || []).join(" ") + " " + (brief.text || "")
  );
  if (!stockout && !hadStockout && !mentionsStockout) return brief;
  const risks = brief.risks.filter(function (row) {
    return row.id !== "zero-oh";
  });
  if (stockout) {
    pushRisk(risks, {
      id: "zero-oh",
      weight: 72,
      title: "Zero on hand",
      metric: "OH " + countLabel(qty || 0) + " · " + compact(ytd) + " still billed YTD",
      why: "The SKU is selling with no extract on-hand — check POs, transfers, and shorts.",
      href: opts.inventoryHref || "",
    });
  }
  const rank = { critical: 3, high: 2, watch: 1 } as const;
  risks.sort(function (a, b) {
    if (rank[b.severity] !== rank[a.severity]) return rank[b.severity] - rank[a.severity];
    return a.id < b.id ? -1 : 1;
  });
  const snap: Product360Snap = {
    name: opts.product || "",
    product: opts.product || "",
    productLine: "",
    priceGroup: "",
    vendor: "",
    letter: "",
    ytd: ytd,
    lytd: 0,
    growthPct: null,
    gp: 0,
    gpLy: 0,
    gpPct: null,
    invoices: 0,
    units: 0,
    customers: 0,
    inventoryValue: 0,
    onHand: qty,
    gmroi: null,
    turns: null,
    shortValue: 0,
    shortQty: 0,
    returnSales: 0,
    returnPct: null,
    openOrderSales: 0,
    openOrders: 0,
    hrefs: Object.assign(
      {
        invoices: "",
        topProducts: "",
        margin: "",
        inventory: "",
        gmroi: "",
        shorts: "",
        returns: "",
        orders: "",
      },
      opts.hrefs || {},
      { inventory: opts.inventoryHref || (opts.hrefs && opts.hrefs.inventory) || "" }
    ),
  };
  const health = healthLabel(snap, risks);
  const drivers = buildDrivers(snap, risks);
  const actions = buildActions(snap, risks);
  const headline = defaultHeadline(snap, risks, health);
  return {
    health: health,
    headline: headline,
    drivers: drivers,
    risks: risks.slice(0, 5),
    actions: actions,
    followUps: brief.followUps,
    text: formatMorningBriefText({ health: health, headline: headline, drivers: drivers, actions: actions }),
  };
}

export function polishProduct360Brief(brief: Product360Brief, rawHeadline: string): Product360Brief {
  const headline = sanitizePolishedHeadline(rawHeadline, brief.health, brief.headline);
  return {
    health: brief.health,
    headline: headline,
    drivers: brief.drivers,
    risks: brief.risks,
    actions: brief.actions,
    followUps: brief.followUps,
    text: formatMorningBriefText({
      health: brief.health,
      headline: headline,
      drivers: brief.drivers,
      actions: brief.actions,
    }),
  };
}

export function defaultProduct360Sources(hrefs: Product360Snap["hrefs"]): Product360Source[] {
  return [
    { label: "Invoice lines", href: hrefs.invoices, metric: "YTD / LYTD LINE.EXT + GP" },
    { label: "Top Products", href: hrefs.topProducts, metric: "SKU rank / mix" },
    { label: "Margin Report", href: hrefs.margin, metric: "GP$ / GP%" },
    { label: "Inventory Overview", href: hrefs.inventory, metric: "on-hand $ / OH" },
    { label: "GMROI / Turns", href: hrefs.gmroi, metric: "SKU GMROI" },
    { label: "Inventory Shorts", href: hrefs.shorts, metric: "short $ vs 4-week cover" },
  ];
}
