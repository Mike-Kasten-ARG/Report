import { formatMorningBriefText, sanitizePolishedHeadline } from "../executiveExceptions";
import { customerLetterGrade } from "./customerBrief";

export type Vendor360Source = { label: string; href: string; metric?: string };

export type Vendor360Action = { label: string; href: string };

export type Vendor360Risk = {
  id: string;
  severity: "critical" | "high" | "watch";
  title: string;
  metric: string;
  why: string;
  href: string;
};

export type Vendor360FollowUp = { label: string; question: string };

export type Vendor360Brief = {
  health: string;
  headline: string;
  drivers: string[];
  risks: Vendor360Risk[];
  actions: Vendor360Action[];
  followUps: Vendor360FollowUp[];
  text: string;
};

export type Vendor360Snap = {
  name: string;
  vendor: string;
  score: number | null;
  rank: number | null;
  peers: number;
  letter: string;
  ytd: number;
  lytd: number;
  growthPct: number | null;
  gp: number;
  gpPct: number | null;
  fillPct: number | null;
  returnPct: number | null;
  openPoCount: number;
  openPoValue: number;
  receiptsYtd: number;
  receiptsYtdCount: number;
  lateCount: number;
  lateValue: number;
  overdueOpens: number | null;
  apBalance: number;
  apOverdue: number;
  apOverduePct: number;
  apInvoices: number;
  agedAp: number;
  hurt: string[];
  help: string[];
  hrefs: {
    scorecard: string;
    openPos: string;
    receipts: string;
    lateInbound: string;
    ap: string;
    apOverdue: string;
  };
};

export function vendorLetterGrade(score: number | null) {
  return customerLetterGrade(score);
}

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

function healthLabel(snap: Vendor360Snap, risks: Vendor360Risk[]) {
  const top = risks[0];
  if (top && top.severity === "critical") return "Strained";
  const score = snap.score;
  if (score != null && score >= 60 && (!top || top.severity === "watch")) return "Healthy";
  if (score != null && score >= 45) return "Mixed";
  if (score == null && !risks.length && (snap.ytd > 0 || snap.openPoCount > 0 || snap.receiptsYtd > 0)) {
    return "Mixed";
  }
  if (!risks.length && (score == null || score >= 50)) return "Healthy";
  return "Strained";
}

function severityFor(score: number): Vendor360Risk["severity"] {
  if (score >= 80) return "critical";
  if (score >= 55) return "high";
  return "watch";
}

function pushRisk(rows: Vendor360Risk[], row: Omit<Vendor360Risk, "severity"> & { weight: number }) {
  rows.push({
    id: row.id,
    severity: severityFor(row.weight),
    title: row.title,
    metric: row.metric,
    why: row.why,
    href: row.href,
  });
}

export function buildVendor360Risks(snap: Vendor360Snap): Vendor360Risk[] {
  const rows: Vendor360Risk[] = [];
  const hrefs = snap.hrefs;

  if (snap.score != null && snap.score < 50) {
    pushRisk(rows, {
      id: "score",
      weight: Math.min(95, 58 + (50 - snap.score)),
      title: "Scorecard " + (snap.letter || "F"),
      metric:
        snap.letter +
        " · " +
        snap.score.toFixed(1) +
        "/100" +
        (snap.rank != null ? " · rank " + String(snap.rank) : ""),
      why: "Peer rank is the mix — sell-through, GP%, growth, fill, and returns — not a single PO.",
      href: hrefs.scorecard,
    });
  }

  if (snap.growthPct != null && snap.growthPct <= -5 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "yoy",
      weight: Math.min(92, 50 + Math.abs(snap.growthPct) * 1.4),
      title: "Sell-through behind last year",
      metric:
        compact(snap.ytd) +
        " YTD · " +
        (snap.growthPct > 0 ? "+" : "") +
        snap.growthPct.toFixed(1) +
        "% vs LYTD " +
        compact(snap.lytd),
      why: "Invoice lines for this vendor's product are behind the same span last year.",
      href: hrefs.scorecard,
    });
  }

  if (snap.lateCount > 0 || snap.lateValue > 0) {
    pushRisk(rows, {
      id: "late-inbound",
      weight: Math.min(96, 46 + Math.min(40, snap.lateCount * 8 + snap.lateValue / 8000)),
      title: "Late inbound POs",
      metric:
        countLabel(snap.lateCount) +
        " late POs" +
        (snap.lateValue > 0 ? " · " + compact(snap.lateValue) + " open" : ""),
      why: "Still-open POs past request or promise date are the inbound miss on this supplier.",
      href: hrefs.lateInbound,
    });
  } else if (snap.overdueOpens != null && snap.overdueOpens > 0) {
    pushRisk(rows, {
      id: "overdue-opens",
      weight: Math.min(78, 36 + Math.min(28, snap.overdueOpens * 6)),
      title: "Overdue open POs",
      metric: countLabel(snap.overdueOpens) + " overdue opens on the vendor rollup",
      why: "Purchasing vendors already flags overdue opens for this supplier.",
      href: hrefs.openPos,
    });
  }

  if (snap.apOverduePct >= 15 && snap.apOverdue > 0) {
    pushRisk(rows, {
      id: "ap-overdue",
      weight: Math.min(98, 48 + snap.apOverduePct * 1.4),
      title: "Overdue AP",
      metric:
        compact(snap.apOverdue) +
        " overdue · " +
        snap.apOverduePct.toFixed(0) +
        "% of open AP " +
        compact(snap.apBalance),
      why: "Past-due payables are the cash and discount lever on this vendor.",
      href: hrefs.apOverdue || hrefs.ap,
    });
  } else if (snap.agedAp > 0 && snap.apBalance > 0) {
    pushRisk(rows, {
      id: "ap-aged",
      weight: Math.min(80, 40 + Math.min(30, snap.agedAp / 4000)),
      title: "Aged open AP",
      metric: compact(snap.agedAp) + " in 91+ day invoices",
      why: "Older AP balances are the ones that lose discount and get noisy.",
      href: hrefs.ap,
    });
  }

  if (snap.fillPct != null && snap.fillPct < 85) {
    pushRisk(rows, {
      id: "fill",
      weight: Math.min(84, 40 + (85 - snap.fillPct) * 1.6),
      title: "Fill rate lagging",
      metric: snap.fillPct.toFixed(1) + "% fill on the vendor scorecard",
      why: "Fill is original vs backordered qty on this vendor's invoice lines.",
      href: hrefs.scorecard,
    });
  }

  if (snap.returnPct != null && snap.returnPct >= 10 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "returns",
      weight: Math.min(80, 36 + snap.returnPct * 2),
      title: "Returns elevated",
      metric: snap.returnPct.toFixed(1) + "% return $ vs sell-through",
      why: "Return dollars on this vendor's product show up in the scorecard mix.",
      href: hrefs.scorecard,
    });
  }

  rows.sort(function (a, b) {
    const rank = { critical: 3, high: 2, watch: 1 };
    if (rank[b.severity] !== rank[a.severity]) return rank[b.severity] - rank[a.severity];
    return a.id < b.id ? -1 : 1;
  });
  return rows.slice(0, 5);
}

function pickPositive(snap: Vendor360Snap) {
  if (snap.growthPct != null && snap.growthPct >= 3 && snap.ytd > 0) {
    return "Sell-through " + compact(snap.ytd) + " is " + snap.growthPct.toFixed(1) + "% ahead of last year.";
  }
  if (snap.help.length) return snap.help[0];
  if (snap.score != null && snap.rank != null) {
    return "Scorecard " + snap.score.toFixed(1) + "/100, rank " + String(snap.rank) + " of " + countLabel(snap.peers) + ".";
  }
  if (snap.receiptsYtd > 0) return "Receipts YTD are " + compact(snap.receiptsYtd) + ".";
  if (snap.openPoCount > 0) {
    return countLabel(snap.openPoCount) + " open POs" + (snap.openPoValue > 0 ? " · " + compact(snap.openPoValue) : "") + ".";
  }
  return "No single fire on the exception list.";
}

function buildDrivers(snap: Vendor360Snap, risks: Vendor360Risk[]) {
  const drivers: string[] = [];
  const n = Math.min(2, risks.length);
  for (let i = 0; i < n; i++) {
    drivers.push(risks[i].metric ? risks[i].title + ": " + risks[i].metric : risks[i].why);
  }
  for (let i = 0; i < snap.hurt.length && drivers.length < 4; i++) {
    if (drivers.indexOf(snap.hurt[i]) < 0) drivers.push("Dragged by " + snap.hurt[i]);
  }
  for (let i = 0; i < snap.help.length && drivers.length < 4; i++) {
    if (drivers.indexOf(snap.help[i]) < 0) drivers.push("Lifted by " + snap.help[i]);
  }
  if (drivers.length < 2) drivers.push(pickPositive(snap));
  if (snap.openPoCount > 0 && drivers.length < 4) {
    const line =
      countLabel(snap.openPoCount) +
      " open POs" +
      (snap.openPoValue > 0 ? " · " + compact(snap.openPoValue) : "") +
      (snap.lateCount > 0 ? " · " + countLabel(snap.lateCount) + " late" : "") +
      ".";
    if (drivers.indexOf(line) < 0) drivers.push(line);
  }
  if (snap.receiptsYtd > 0 && drivers.length < 4) {
    const line =
      "Receipts YTD " +
      compact(snap.receiptsYtd) +
      (snap.receiptsYtdCount > 0 ? " · " + countLabel(snap.receiptsYtdCount) + " receipts" : "") +
      ".";
    if (drivers.indexOf(line) < 0) drivers.push(line);
  }
  const unique: string[] = [];
  for (let i = 0; i < drivers.length; i++) {
    if (unique.indexOf(drivers[i]) < 0) unique.push(drivers[i]);
  }
  return unique.slice(0, 4);
}

function buildActions(snap: Vendor360Snap, risks: Vendor360Risk[]): Vendor360Action[] {
  const actions: Vendor360Action[] = [];
  const n = Math.min(3, risks.length);
  for (let i = 0; i < n; i++) {
    const row = risks[i];
    let label = row.title;
    if (row.id === "late-inbound" || row.id === "overdue-opens") label = "Work late inbound for " + snap.name + ".";
    else if (row.id === "ap-overdue" || row.id === "ap-aged") label = "Work open AP on " + snap.name + ".";
    else if (row.id === "yoy") label = "Open the vendor scorecard and check the YoY mix.";
    else if (row.id === "score" || row.id === "fill" || row.id === "returns") {
      label = "Dig into the vendor scorecard mix.";
    }
    actions.push({ label: label, href: row.href });
  }
  if (!actions.length) {
    actions.push({ label: "Stay on open POs, receipts, and AP for " + snap.name + ".", href: snap.hrefs.scorecard });
  }
  while (actions.length < 3) {
    const extras: Vendor360Action[] = [
      { label: "Review open POs for " + snap.name + ".", href: snap.hrefs.openPos },
      { label: "Check receipts year to date.", href: snap.hrefs.receipts },
      { label: "Work open AP before it ages.", href: snap.hrefs.ap },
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

function defaultHeadline(snap: Vendor360Snap, risks: Vendor360Risk[], health: string) {
  const gradeBit =
    snap.score != null
      ? "Scorecard " + snap.letter + " (" + snap.score.toFixed(1) + "/100)."
      : "Scorecard unscored in this filter.";
  const top = risks[0];
  if (top) return health + ". " + gradeBit + " Biggest risk: " + (top.metric || top.why) + ".";
  return health + ". " + gradeBit + " " + pickPositive(snap);
}

export function buildVendor360FollowUps(snap: Vendor360Snap): Vendor360FollowUp[] {
  const name = snap.name || "this vendor";
  const vendor = snap.vendor || name;
  return [
    {
      label: "Score and rank",
      question: "What is the vendor scorecard grade and rank for " + vendor + " (" + name + ")?",
    },
    {
      label: "Open POs and late inbound",
      question: "How much is open on POs and which inbound is late for vendor " + vendor + " (" + name + ")?",
    },
    {
      label: "AP overdue",
      question: "How much open AP and overdue AP does vendor " + vendor + " (" + name + ") have?",
    },
    {
      label: "What to do next",
      question: "How healthy is this vendor " + vendor + " and what should I do next?",
    },
  ];
}

export function buildVendor360Brief(snap: Vendor360Snap): Vendor360Brief {
  const risks = buildVendor360Risks(snap);
  const health = healthLabel(snap, risks);
  const drivers = buildDrivers(snap, risks);
  const actions = buildActions(snap, risks);
  const headline = defaultHeadline(snap, risks, health);
  const followUps = buildVendor360FollowUps(snap);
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

export function vendor360Prompt(snap: Vendor360Snap, brief: Vendor360Brief) {
  return (
    "You are Mike, the Ask Mike BI analyst for an electrical wholesale distributor. " +
    "Rewrite ONLY the vendor headline below. Keep the same facts and numbers. " +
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
        vendorName: snap.name,
        vendor: snap.vendor,
        health: brief.health,
        letter: snap.letter,
        score: snap.score,
        rank: snap.rank,
        ytd: snap.ytd,
        lytd: snap.lytd,
        growthPct: snap.growthPct,
        gp: snap.gp,
        gpPct: snap.gpPct,
        fillPct: snap.fillPct,
        returnPct: snap.returnPct,
        openPoCount: snap.openPoCount,
        openPoValue: snap.openPoValue,
        receiptsYtd: snap.receiptsYtd,
        lateCount: snap.lateCount,
        lateValue: snap.lateValue,
        apBalance: snap.apBalance,
        apOverdue: snap.apOverdue,
        apOverduePct: snap.apOverduePct,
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

export function polishVendor360Brief(brief: Vendor360Brief, rawHeadline: string): Vendor360Brief {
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

export function defaultVendor360Sources(hrefs: Vendor360Snap["hrefs"]): Vendor360Source[] {
  return [
    { label: "Vendor Scorecard", href: hrefs.scorecard, metric: "peer score / sell-through vs LYTD" },
    { label: "Open POs", href: hrefs.openPos, metric: "open purchase orders" },
    { label: "Receipts", href: hrefs.receipts, metric: "receipts YTD" },
    { label: "Late inbound", href: hrefs.lateInbound, metric: "overdue open POs" },
    { label: "AP Open", href: hrefs.ap, metric: "open AP / aging" },
  ];
}
