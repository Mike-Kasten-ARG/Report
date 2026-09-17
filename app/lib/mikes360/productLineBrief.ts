import { formatMorningBriefText, sanitizePolishedHeadline } from "../executiveExceptions";

export type ProductLine360Source = { label: string; href: string; metric?: string };

export type ProductLine360Action = { label: string; href: string };

export type ProductLine360Risk = {
  id: string;
  severity: "critical" | "high" | "watch";
  title: string;
  metric: string;
  why: string;
  href: string;
};

export type ProductLine360FollowUp = { label: string; question: string };

export type ProductLine360Brief = {
  health: string;
  headline: string;
  drivers: string[];
  risks: ProductLine360Risk[];
  actions: ProductLine360Action[];
  followUps: ProductLine360FollowUp[];
  text: string;
};

export type ProductLine360Snap = {
  name: string;
  score: number | null;
  letter: string;
  gradeLabel: string;
  ytd: number;
  lytd: number;
  growthPct: number | null;
  gp: number;
  gpLy: number;
  gpPct: number | null;
  invoices: number;
  skus: number;
  customers: number;
  inventoryValue: number;
  gmroi: number | null;
  turns: number | null;
  shortValue: number;
  atRiskSkus: number;
  returnSales: number;
  topSkuName: string;
  topSkuSales: number;
  topCustomerName: string;
  topCustomerShare: number | null;
  marginDropName: string;
  marginDrop: number;
  hrefs: {
    invoices: string;
    topProducts: string;
    margin: string;
    inventory: string;
    gmroi: string;
    shorts: string;
    returns: string;
  };
};

function compact(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(0) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function countLabel(n: number) {
  return Math.round(Number(n) || 0).toLocaleString("en-US");
}

/** Mix grade from YoY sales and GP% — there is no product-line scorecard. */
export function productLineLetterGrade(growthPct: number | null, gpPct: number | null) {
  let score = 50;
  if (growthPct != null && Number.isFinite(growthPct)) {
    score += Math.max(-25, Math.min(25, growthPct));
  }
  if (gpPct != null && Number.isFinite(gpPct)) {
    score += Math.max(-20, Math.min(20, (gpPct - 18) * 1.2));
  }
  score = Math.max(0, Math.min(100, Math.round(score * 10) / 10));
  let letter = "C";
  let label = "In line with last year";
  if (score >= 80) {
    letter = "A";
    label = "Ahead on mix vs last year";
  } else if (score >= 68) {
    letter = "B";
    label = "Solid mix vs last year";
  } else if (score >= 55) {
    letter = "C+";
    label = "Slightly ahead of last year";
  } else if (score >= 45) {
    letter = "C";
    label = "In line with last year";
  } else if (score >= 32) {
    letter = "D";
    label = "Behind last year";
  } else {
    letter = "F";
    label = "Well behind last year";
  }
  return { score: score, letter: letter, label: label };
}

function healthLabel(snap: ProductLine360Snap, risks: ProductLine360Risk[]) {
  const top = risks[0];
  if (top && top.severity === "critical") return "Strained";
  const score = snap.score;
  if (score != null && score >= 60 && (!top || top.severity === "watch")) return "Healthy";
  if (score != null && score >= 45) return "Mixed";
  if (score == null && !risks.length && snap.ytd > 0) return "Mixed";
  if (!risks.length && (score == null || score >= 50)) return "Healthy";
  return "Strained";
}

function severityFor(score: number): ProductLine360Risk["severity"] {
  if (score >= 80) return "critical";
  if (score >= 55) return "high";
  return "watch";
}

function pushRisk(rows: ProductLine360Risk[], row: Omit<ProductLine360Risk, "severity"> & { weight: number }) {
  rows.push({
    id: row.id,
    severity: severityFor(row.weight),
    title: row.title,
    metric: row.metric,
    why: row.why,
    href: row.href,
  });
}

export function buildProductLine360Risks(snap: ProductLine360Snap): ProductLine360Risk[] {
  const rows: ProductLine360Risk[] = [];
  const hrefs = snap.hrefs;

  if (snap.growthPct != null && snap.growthPct <= -5 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "yoy",
      weight: Math.min(92, 50 + Math.abs(snap.growthPct) * 1.4),
      title: "YTD behind last year",
      metric:
        compact(snap.ytd) +
        " YTD · " +
        snap.growthPct.toFixed(1) +
        "% vs LYTD " +
        compact(snap.lytd),
      why: "This product line is behind the same span last year — check SKU mix and margin before the gap hardens.",
      href: hrefs.invoices,
    });
  }

  if (snap.gpPct != null && snap.gpPct < 15 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "gp",
      weight: Math.min(78, 40 + (15 - snap.gpPct) * 2),
      title: "Thin GP%",
      metric: snap.gpPct.toFixed(1) + "% GP on " + compact(snap.ytd) + " YTD",
      why: "Volume without margin is a different story than a healthy line.",
      href: hrefs.margin,
    });
  }

  if (snap.marginDrop < 0 && snap.marginDropName) {
    pushRisk(rows, {
      id: "margin-drop",
      weight: Math.min(76, 38 + Math.min(30, Math.abs(snap.marginDrop) / 4000)),
      title: "Margin drop",
      metric: snap.marginDropName + " · GP " + compact(snap.marginDrop) + " vs last year",
      why: "The Margin Report already flagged a SKU or account on this line whose GP$ fell versus last year.",
      href: hrefs.margin,
    });
  }

  if (snap.topCustomerShare != null && snap.topCustomerShare >= 40 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "concentration",
      weight: Math.min(80, 36 + snap.topCustomerShare * 0.6),
      title: "Line concentrated",
      metric:
        (snap.topCustomerName || "Top account") +
        " · " +
        snap.topCustomerShare.toFixed(0) +
        "% of YTD",
      why: "One account is carrying a large share of this product line's billed year.",
      href: hrefs.invoices,
    });
  }

  if (snap.shortValue > 0 || snap.atRiskSkus >= 3) {
    pushRisk(rows, {
      id: "shorts",
      weight: Math.min(84, 40 + Math.min(30, snap.atRiskSkus * 4) + Math.min(20, snap.shortValue / 8000)),
      title: "Short / at-risk stock",
      metric:
        compact(snap.shortValue) +
        " short · " +
        countLabel(snap.atRiskSkus) +
        " at-risk SKUs",
      why: "Need is peak weekly demand × 4 cover weeks. Shorts on this line hide lost sales until the customer calls.",
      href: hrefs.shorts,
    });
  }

  if (snap.gmroi != null && snap.gmroi > 0 && snap.gmroi < 1 && snap.inventoryValue > 0) {
    pushRisk(rows, {
      id: "gmroi",
      weight: Math.min(72, 34 + (1 - snap.gmroi) * 24),
      title: "Soft GMROI",
      metric:
        snap.gmroi.toFixed(2) +
        " GMROI" +
        (snap.turns != null ? " · " + snap.turns.toFixed(1) + " turns" : "") +
        " on " +
        compact(snap.inventoryValue),
      why: "Annualized GMROI is 12-week GP scaled to a year, divided by stock value on this line.",
      href: hrefs.gmroi,
    });
  }

  if (snap.returnSales > 0 && snap.ytd > 0 && snap.returnSales / snap.ytd >= 0.04) {
    pushRisk(rows, {
      id: "returns",
      weight: Math.min(70, 32 + (snap.returnSales / snap.ytd) * 200),
      title: "Returns on the line",
      metric: compact(snap.returnSales) + " returned vs " + compact(snap.ytd) + " YTD",
      why: "Return dollars on this product line are high enough to check SKU mix and shipping errors.",
      href: hrefs.returns,
    });
  }

  rows.sort(function (a, b) {
    const rank = { critical: 3, high: 2, watch: 1 };
    if (rank[b.severity] !== rank[a.severity]) return rank[b.severity] - rank[a.severity];
    return a.id < b.id ? -1 : 1;
  });
  return rows.slice(0, 5);
}

function pickPositive(snap: ProductLine360Snap) {
  if (snap.growthPct != null && snap.growthPct >= 3 && snap.ytd > 0) {
    return "YTD sales " + compact(snap.ytd) + " are " + snap.growthPct.toFixed(1) + "% ahead of last year.";
  }
  if (snap.topSkuName && snap.topSkuSales > 0) {
    return "Top SKU " + snap.topSkuName + " billed " + compact(snap.topSkuSales) + ".";
  }
  if (snap.ytd > 0) return "The line still has " + compact(snap.ytd) + " billed year to date.";
  return "No single fire on the exception list.";
}

function buildDrivers(snap: ProductLine360Snap, risks: ProductLine360Risk[]) {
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
  if (snap.gpPct != null && snap.ytd > 0 && drivers.length < 4) {
    drivers.push("GP " + compact(snap.gp) + " · " + snap.gpPct.toFixed(1) + "% of sales.");
  }
  const unique: string[] = [];
  for (let i = 0; i < drivers.length; i++) {
    if (unique.indexOf(drivers[i]) < 0) unique.push(drivers[i]);
  }
  return unique.slice(0, 4);
}

function buildActions(snap: ProductLine360Snap, risks: ProductLine360Risk[]): ProductLine360Action[] {
  const actions: ProductLine360Action[] = [];
  const n = Math.min(3, risks.length);
  for (let i = 0; i < n; i++) {
    const row = risks[i];
    let label = row.title;
    if (row.id === "yoy") label = "Open invoices and check the YoY mix for " + snap.name + ".";
    else if (row.id === "gp" || row.id === "margin-drop") label = "Review margin on this product line.";
    else if (row.id === "concentration") label = "Review the top account on this line.";
    else if (row.id === "shorts") label = "Work shorts and cover on this line.";
    else if (row.id === "gmroi") label = "Check GMROI and turns on this line.";
    else if (row.id === "returns") label = "Review returns on this product line.";
    actions.push({ label: label, href: row.href });
  }
  if (!actions.length) {
    actions.push({ label: "Stay on top SKUs, margin, and inventory cover.", href: snap.hrefs.topProducts });
  }
  while (actions.length < 3) {
    const extras: ProductLine360Action[] = [
      { label: "Review Invoice Dash for " + snap.name + ".", href: snap.hrefs.invoices },
      { label: "Check this line's top products.", href: snap.hrefs.topProducts },
      { label: "Open inventory GMROI for this line.", href: snap.hrefs.gmroi },
    ];
    const next = extras[actions.length] || extras[0];
    let found = false;
    for (let i = 0; i < actions.length; i++) {
      if (actions[i].href === next.href) found = true;
    }
    if (!found) actions.push(next);
    else break;
  }
  return actions.slice(0, 3);
}

function defaultHeadline(snap: ProductLine360Snap, risks: ProductLine360Risk[], health: string) {
  const gradeBit = "Mix grade " + snap.letter + " (" + (snap.score != null ? snap.score.toFixed(1) : "—") + "/100).";
  const top = risks[0];
  if (top) return health + ". " + gradeBit + " Biggest risk: " + (top.metric || top.why) + ".";
  return health + ". " + gradeBit + " " + pickPositive(snap);
}

export function buildProductLine360FollowUps(snap: ProductLine360Snap): ProductLine360FollowUp[] {
  const name = snap.name || "this product line";
  return [
    {
      label: "Line health",
      question: "How healthy is product line " + name + " and what should I do next?",
    },
    {
      label: "Top SKUs",
      question: "Which SKUs and customers drive product line " + name + "?",
    },
    {
      label: "Inventory",
      question: "What is inventory value, GMROI, and short stock for product line " + name + "?",
    },
    {
      label: "Margin",
      question: "Where is margin dropping on product line " + name + "?",
    },
  ];
}

export function buildProductLine360Brief(snap: ProductLine360Snap): ProductLine360Brief {
  const risks = buildProductLine360Risks(snap);
  const health = healthLabel(snap, risks);
  const drivers = buildDrivers(snap, risks);
  const actions = buildActions(snap, risks);
  const headline = defaultHeadline(snap, risks, health);
  const followUps = buildProductLine360FollowUps(snap);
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

export function productLine360Prompt(snap: ProductLine360Snap, brief: ProductLine360Brief) {
  return (
    "You are Mike, the Ask Mike BI analyst for an electrical wholesale distributor. " +
    "Rewrite ONLY the product-line headline below. Keep the same facts and numbers. " +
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
        productLine: snap.name,
        health: brief.health,
        letter: snap.letter,
        score: snap.score,
        ytd: snap.ytd,
        lytd: snap.lytd,
        growthPct: snap.growthPct,
        gp: snap.gp,
        gpPct: snap.gpPct,
        skus: snap.skus,
        customers: snap.customers,
        inventoryValue: snap.inventoryValue,
        gmroi: snap.gmroi,
        shortValue: snap.shortValue,
        topSkuName: snap.topSkuName,
        topCustomerName: snap.topCustomerName,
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

export function polishProductLine360Brief(brief: ProductLine360Brief, rawHeadline: string): ProductLine360Brief {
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

export function defaultProductLine360Sources(hrefs: ProductLine360Snap["hrefs"]): ProductLine360Source[] {
  return [
    { label: "Invoice Overview", href: hrefs.invoices, metric: "YTD / YoY line sales" },
    { label: "Top Products", href: hrefs.topProducts, metric: "SKU sales / GP" },
    { label: "Margin Report", href: hrefs.margin, metric: "GP$ drop signals" },
    { label: "Inventory Overview", href: hrefs.inventory, metric: "stock value / SKUs" },
    { label: "Inventory GMROI", href: hrefs.gmroi, metric: "GMROI / turns" },
    { label: "Inventory Shorts", href: hrefs.shorts, metric: "short $ / at-risk SKUs" },
    { label: "Returns", href: hrefs.returns, metric: "return $ on this line" },
  ];
}
