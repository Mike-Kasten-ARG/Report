// @ts-nocheck
import { formatMoneyCompact, formatNumber } from "./format/display";

export type ExceptionSeverityLabel = "critical" | "high" | "watch";

export type ExecutiveException = {
  id: string;
  severity: number;
  severityLabel: ExceptionSeverityLabel;
  title: string;
  metric: string;
  why: string;
  detail: string;
  action: string;
  href: string;
};

export type MorningBriefAction = {
  label: string;
  href: string;
};

export type MorningBrief = {
  health: string;
  headline: string;
  drivers: string[];
  actions: MorningBriefAction[];
  text: string;
  /** Lets the existing Demo overlay rewrite forecast names in drivers/text. */
  nteCustomerId?: string | null;
  accountName?: string | null;
};

function compact(n: number) {
  return formatMoneyCompact(n, "$0");
}

function capWords(text: string, max: number) {
  const parts = String(text || "")
    .trim()
    .split(/\s+/);
  if (parts.length <= max) return parts.join(" ");
  return parts.slice(0, max).join(" ");
}

function countLabel(n: number) {
  return formatNumber(Math.round(Number(n) || 0), { empty: "0" });
}

function pctPoints(n: number, digits: number) {
  return (Number(n) * 100).toFixed(digits);
}

export function isSyncGapZero(amount: number, ytd: number) {
  return !(Number(amount) > 0) && Number(ytd) > 0;
}

export function severityLabelFor(score: number): ExceptionSeverityLabel {
  if (score >= 80) return "critical";
  if (score >= 55) return "high";
  return "watch";
}

function pushException(rows: ExecutiveException[], row: Omit<ExecutiveException, "severityLabel" | "detail">) {
  const metric = String(row.metric || "").trim();
  const why = String(row.why || "").trim();
  rows.push({
    id: row.id,
    severity: row.severity,
    severityLabel: severityLabelFor(row.severity),
    title: row.title,
    metric: metric,
    why: why,
    detail: metric && why ? metric + " — " + why : metric || why,
    action: row.action,
    href: row.href,
  });
}

export function finiteNumberOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function isPlaceholderGradeLetter(letter: unknown): boolean {
  const s = String(letter || "").trim();
  if (!s) return true;
  const lower = s.toLowerCase();
  return s === "—" || s === "-" || lower === "unscored" || lower === "n/a";
}

/** Real YTD vs last-year grade. Number(null) === 0 must not count as a scored 0. */
export function scoredSalesGrade(input: { gradeScore?: unknown; gradeLetter?: unknown } | null): {
  score: number;
  letter: string;
} | null {
  if (!input) return null;
  const score = finiteNumberOrNull(input.gradeScore);
  if (score == null) return null;
  const letter = String(input.gradeLetter || "").trim();
  if (isPlaceholderGradeLetter(letter)) return null;
  return { score: score, letter: letter };
}

/** Ratio (0.101 = +10.1%). Null/empty stay null — Number(null) === 0 is not "flat vs last year". */
export function yoySalesPct(input: { ytd?: unknown; lytd?: unknown; ytdVsLytdPct?: unknown } | null): number | null {
  if (!input) return null;
  const pct = finiteNumberOrNull(input.ytdVsLytdPct);
  if (pct != null) return pct;
  const lytd = finiteNumberOrNull(input.lytd);
  if (lytd == null) return null;
  const ytd = Number(input.ytd) || 0;
  if (!lytd) return ytd ? 1 : 0;
  return (ytd - lytd) / Math.abs(lytd);
}

/**
 * Only a scored mix grade below 50 may fire. Skip:
 * - null / "—" / unscored (Number(null) === 0 used to look like a crash)
 * - 0.0/100 while billed YTD is ahead of last year (impossible from the scorecard)
 */
export function salesGradeToFlag(input: {
  gradeScore?: unknown;
  gradeLetter?: unknown;
  ytd?: unknown;
  lytd?: unknown;
  ytdVsLytdPct?: unknown;
} | null) {
  const graded = scoredSalesGrade(input);
  if (!graded || graded.score >= 50) return null;
  const pct = yoySalesPct(input);
  if (graded.score <= 0 && pct != null && pct >= 0) return null;
  return graded;
}

function healthLabel(score: number | null, exceptions: ExecutiveException[]) {
  if (exceptions.length && exceptions[0].severity >= 80) return "Strained";
  if (score == null) {
    if (!exceptions.length) return "Unscored";
    if (exceptions[0].severity >= 55) return "Mixed";
    return "Unscored";
  }
  if (score >= 60 && (!exceptions.length || exceptions[0].severity < 55)) return "Healthy";
  if (score >= 45) return "Mixed";
  return "Strained";
}

export function lateInboundMetric(input: any) {
  const past = Number(input && input.pastPromisePos);
  const aged = Number(input && input.agedNoDuePos);
  const overdue = Number(input && input.overdueOpenPos);
  const parts: string[] = [];
  if (Number.isFinite(past) && past > 0) parts.push(countLabel(past) + " open POs past promise");
  if (Number.isFinite(aged) && aged > 0) parts.push(countLabel(aged) + " open POs aged 14+ days with no promise date");
  if (!parts.length && Number.isFinite(overdue) && overdue > 0) parts.push(countLabel(overdue) + " late open POs");
  const openPoCount = input && input.openPoCount;
  const openPoValue = Number(input && input.openPoValue) || 0;
  if (openPoCount != null && Number.isFinite(Number(openPoCount))) {
    parts.push(countLabel(Number(openPoCount)) + " open (" + compact(openPoValue) + ")");
  }
  return parts.join(" · ");
}

export function buildExecutiveExceptions(input: any): ExecutiveException[] {
  const rows: ExecutiveException[] = [];
  const hrefs = (input && input.hrefs) || {};
  const ytd = Number(input.ytd) || 0;
  const syncGapMonth = !!input.syncGapMonth;

  const graded = salesGradeToFlag(input);
  if (graded) {
    pushException(rows, {
      id: "sales-grade",
      severity: Math.min(95, 58 + (50 - graded.score)),
      title: "Sales grade " + graded.letter,
      metric: graded.letter + " · " + graded.score.toFixed(1) + "/100 vs last year",
      why: "The YTD scorecard is behind last year — mix, not a single invoice, is the issue.",
      action: "Open the Sales Scorecard and see which metric is dragging the mix.",
      href: hrefs.salesScorecard,
    });
  }

  const ytdPct = yoySalesPct(input);
  if (ytdPct != null && ytdPct <= -0.05 && ytd > 0) {
    pushException(rows, {
      id: "ytd",
      severity: Math.min(92, 50 + Math.abs(ytdPct) * 160),
      title: "YTD behind last year",
      metric:
        compact(ytd) +
        " YTD · " +
        pctPoints(ytdPct, 1) +
        "% vs LYTD " +
        compact(Number(input.lytd) || 0),
      why: "The year is behind the same span last year — check salesman and branch mix before the gap hardens.",
      action: "Open Invoice Overview and check salesman / branch mix.",
      href: hrefs.invoiceOverview,
    });
  }

  const mom = input.momDelta;
  if (!syncGapMonth && mom != null && Number.isFinite(Number(mom)) && Number(mom) <= -5) {
    pushException(rows, {
      id: "sales-mom",
      severity: Math.min(80, 40 + Math.abs(Number(mom)) * 2),
      title: "Score slipped vs last month",
      metric: Number(mom).toFixed(1) + " pts vs last month",
      why: "The calendar-month sales grade cooled — catch it before YTD follows.",
      action: "Open the Sales Scorecard Last month view.",
      href: hrefs.salesScorecard,
    });
  }

  const arOverdue = finiteNumberOrNull(input.arOverdue);
  const arOverduePctRaw = finiteNumberOrNull(input.arOverduePct);
  const arOverduePct = arOverduePctRaw == null ? null : arOverduePctRaw > 1 ? arOverduePctRaw / 100 : arOverduePctRaw;
  if (arOverdue != null && arOverduePct != null && arOverduePct >= 0.15 && arOverdue > 0) {
    pushException(rows, {
      id: "ar-overdue",
      severity: Math.min(98, 48 + arOverduePct * 140),
      title: "Overdue AR",
      metric:
        compact(arOverdue) +
        " overdue · " +
        pctPoints(arOverduePct, 0) +
        "% of open AR " +
        compact(Number(input.ar) || 0),
      why: "Cash sitting in past-due invoices is the fastest lever on working capital this morning.",
      action: "Work AR Open overdue invoices.",
      href: hrefs.arOverdue || hrefs.arOpen,
    });
  }

  const shortValue = Number(input.shortValue) || 0;
  const atRiskSkus = Number(input.atRiskSkus) || 0;
  if (shortValue > 25000 || atRiskSkus >= 25) {
    pushException(rows, {
      id: "inventory-shorts",
      severity: Math.min(88, 42 + Math.min(30, shortValue / 15000) + Math.min(16, atRiskSkus / 4)),
      title: "Inventory shorts",
      metric: compact(shortValue) + " short · " + countLabel(atRiskSkus) + " at-risk SKUs",
      why: "Short A-items starve fill rate and push orders onto backorder.",
      action: "Cover Inventory Shorts — A items first.",
      href: hrefs.inventoryShorts,
    });
  }

  const fillRate = input.fillRate;
  if (fillRate != null && Number.isFinite(Number(fillRate)) && Number(fillRate) < 0.9) {
    const pct = Number(fillRate) * 100;
    pushException(rows, {
      id: "ops-fill",
      severity: Math.min(86, 50 + (90 - pct) * 2.2),
      title: "Fill rate",
      metric: pct.toFixed(1) + "% of qty ordered this period",
      why: "Missed fills become backorders and lost next-day revenue.",
      action: "Open Operations fill & rates.",
      href: hrefs.opsOverview,
    });
  }

  const backorderRate = input.backorderRate;
  if (backorderRate != null && Number.isFinite(Number(backorderRate)) && Number(backorderRate) >= 0.08) {
    const pct = Number(backorderRate) * 100;
    pushException(rows, {
      id: "ops-backorders",
      severity: Math.min(84, 42 + pct * 2.8),
      title: "Backorders",
      metric: pct.toFixed(1) + "% of qty ordered on backorder",
      why: "Open backorders are promises already missed — clear them or reset the customer.",
      action: "Open Operations backorders.",
      href: hrefs.opsBackorders || hrefs.opsOverview,
    });
  }

  const openOrders = Number(input.openOrders) || 0;
  const openOrderSales = Number(input.openOrderSales) || 0;
  const agedOpenOrders = Number(input.agedOpenOrders) || 0;
  const agedOpenSales = Number(input.agedOpenSales) || 0;
  if (agedOpenOrders >= 8 || agedOpenSales > 25000) {
    pushException(rows, {
      id: "open-orders",
      severity: Math.min(82, 38 + Math.min(28, agedOpenSales / 4000) + Math.min(16, agedOpenOrders / 2)),
      title: "Aged open orders",
      metric:
        countLabel(agedOpenOrders) +
        " orders 91+ days · " +
        compact(agedOpenSales) +
        (openOrders ? " of " + countLabel(openOrders) + " open (" + compact(openOrderSales) + ")" : ""),
      why: "Stale open orders tie up inventory and hide service failures until the customer calls.",
      action: "Work Open Orders aging 91+ days.",
      href: hrefs.openOrders,
    });
  }

  const quoteCount = Number(input.expiringQuotes) || 0;
  const quoteDollars = Number(input.expiringQuoteDollars) || 0;
  if (quoteCount > 0 && quoteDollars > 0) {
    pushException(rows, {
      id: "quotes",
      severity: Math.min(75, 28 + Math.min(32, quoteDollars / 8000) + Math.min(12, quoteCount / 5)),
      title: "Quotes expiring",
      metric: countLabel(quoteCount) + " open quotes · " + compact(quoteDollars) + " expire in 14 days",
      why: "Expiring quotes are near-term revenue that dies if nobody calls today.",
      action: "Work Quotes expiring in 14 days.",
      href: hrefs.quotesExpiring,
    });
  }

  const overduePos = input.overdueOpenPos;
  const openPoCount = input.openPoCount;
  const openPoValue = Number(input.openPoValue) || 0;
  if (overduePos != null && Number.isFinite(Number(overduePos)) && Number(overduePos) > 0) {
    pushException(rows, {
      id: "purchasing-late",
      severity: Math.min(80, 42 + Math.min(32, Number(overduePos) * 2.5)),
      title: "Late inbound POs",
      metric: lateInboundMetric(input),
      why: "Past promise means the promise date is already late. A blank promise date is only age. $0 open is not counted as stock still due.",
      action: "Open Purchasing late inbound.",
      href: hrefs.purchasingLate || hrefs.purchasingOverview,
    });
  }

  rows.sort(function (a, b) {
    if (b.severity !== a.severity) return b.severity - a.severity;
    return a.id < b.id ? -1 : 1;
  });
  return rows.slice(0, 7);
}

function pickPositive(input: any, exceptions: ExecutiveException[]) {
  if (input && input.exceptionsReady === false) {
    return "Mike is still looking at the books.";
  }
  const ytdPct = yoySalesPct(input);
  if (ytdPct != null && ytdPct >= 0.03) {
    return "YTD sales are " + pctPoints(ytdPct, 1) + "% ahead of last year.";
  }
  const fillRate = input.fillRate;
  if (fillRate != null && Number(fillRate) >= 0.92) {
    return "Fill rate is holding at " + (Number(fillRate) * 100).toFixed(1) + "%.";
  }
  const wc = Number(input.workingCapital) || 0;
  if (wc > 0) {
    return "Working capital (AR + inventory − AP) is " + compact(wc) + ".";
  }
  if (!exceptions.length) return "No single fire on the exception list.";
  return "The books still have " + compact(Number(input.ytd) || 0) + " billed year to date.";
}

function buildDrivers(input: any, exceptions: ExecutiveException[]) {
  const drivers: string[] = [];
  const n = Math.min(3, exceptions.length);
  for (let i = 0; i < n; i++) {
    const row = exceptions[i];
    drivers.push(row.metric ? row.title + ": " + row.metric : row.detail);
  }
  if (drivers.length >= 2) return drivers.slice(0, 3);

  const graded = scoredSalesGrade(input);
  if (graded && !exceptions.some(function (row) { return row.id === "sales-grade"; })) {
    drivers.push("Sales grade " + graded.letter + " (" + graded.score.toFixed(1) + "/100) versus last year.");
  }
  const ytdPct = yoySalesPct(input);
  if (ytdPct != null && Number(input.ytd) > 0 && !exceptions.some(function (row) { return row.id === "ytd"; })) {
    const verb = ytdPct >= 0 ? "ahead of" : "behind";
    drivers.push(
      "YTD sales " + compact(Number(input.ytd) || 0) + " are " + pctPoints(Math.abs(ytdPct), 1) + "% " + verb + " LYTD."
    );
  }
  const fillRate = input.fillRate;
  if (fillRate != null && Number.isFinite(Number(fillRate)) && !exceptions.some(function (row) { return row.id === "ops-fill"; })) {
    drivers.push("Fill rate is " + (Number(fillRate) * 100).toFixed(1) + "% of qty ordered this period.");
  }
  if (drivers.length < 2) {
    drivers.push(pickPositive(input, exceptions));
  }
  const unique: string[] = [];
  for (let i = 0; i < drivers.length; i++) {
    if (unique.indexOf(drivers[i]) < 0) unique.push(drivers[i]);
  }
  return unique.slice(0, 3);
}

function buildActions(exceptions: ExecutiveException[], hrefFallback: string): MorningBriefAction[] {
  const actions: MorningBriefAction[] = [];
  const n = Math.min(3, exceptions.length);
  for (let i = 0; i < n; i++) {
    actions.push({
      label: exceptions[i].action,
      href: exceptions[i].href || hrefFallback,
    });
  }
  if (!actions.length) {
    actions.push({
      label: "Stay on collections, fill, and quote follow-up.",
      href: hrefFallback,
    });
  }
  return actions;
}

function defaultHeadline(input: any, exceptions: ExecutiveException[], health: string) {
  const graded = scoredSalesGrade(input);
  const gradeBit = graded
    ? "Sales grade " + graded.letter + " (" + graded.score.toFixed(1) + "/100)."
    : "Sales grade unscored vs last year.";
  const top = exceptions[0];
  if (top) {
    return health + ". " + gradeBit + " Biggest risk: " + (top.metric || top.detail) + ".";
  }
  return health + ". " + gradeBit + " " + pickPositive(input, exceptions);
}

export function formatMorningBriefText(brief: {
  health: string;
  headline: string;
  drivers: string[];
  actions: MorningBriefAction[];
}) {
  const lines: string[] = [];
  lines.push(String(brief.headline || brief.health || "").trim());
  if (brief.drivers && brief.drivers.length) {
    lines.push("");
    lines.push("Drivers");
    for (let i = 0; i < brief.drivers.length; i++) lines.push("• " + brief.drivers[i]);
  }
  if (brief.actions && brief.actions.length) {
    lines.push("");
    lines.push("Actions");
    for (let i = 0; i < brief.actions.length; i++) {
      lines.push(String(i + 1) + ") " + brief.actions[i].label);
    }
  }
  return lines.join("\n").trim();
}

export function buildMorningBrief(input: any, exceptions: ExecutiveException[]): MorningBrief {
  const graded = scoredSalesGrade(input);
  const health = healthLabel(graded ? graded.score : null, exceptions);
  const drivers = buildDrivers(input, exceptions);
  const fallbackHref = (input.hrefs && input.hrefs.invoiceOverview) || "/executive-overview";
  const actions = buildActions(exceptions, fallbackHref);
  const headline = defaultHeadline(input, exceptions, health);
  return {
    health: health,
    headline: headline,
    drivers: drivers,
    actions: actions,
    text: formatMorningBriefText({ health: health, headline: headline, drivers: drivers, actions: actions }),
  };
}

export function fallbackMorningBrief(input: any, exceptions: ExecutiveException[]) {
  return buildMorningBrief(input, exceptions).text;
}

export function morningBriefPrompt(input: any, exceptions: ExecutiveException[], brief: MorningBrief, predictions?: any[]) {
  return (
    "You are Mike, the Ask Mike BI analyst for an electrical wholesale distributor. " +
    "Rewrite ONLY the CEO headline below. Keep the same facts and numbers. " +
    "Do not add metrics that are not in the facts. Do not invent drivers or actions.\n\n" +
    "Rules:\n" +
    "- Start with the health label: " +
    brief.health +
    ".\n" +
    "- One or two sentences, max 45 words.\n" +
    "- Plain text only. No markdown. No bullet list.\n" +
    "- If yesterday or MTD is $0 while YTD is positive, that is extract lag — never call it a sales crash.\n" +
    "- If forecasts are present, you may mention at most one as a prediction/forecast — never as a booked fact.\n\n" +
    "Headline to rewrite:\n" +
    brief.headline +
    "\n\nFacts (JSON):\n" +
    JSON.stringify(
      {
        asOf: input.asOf,
        health: brief.health,
        gradeLetter: input.gradeLetter,
        gradeScore: input.gradeScore,
        momDelta: input.momDelta,
        ytd: input.ytd,
        lytd: input.lytd,
        ytdVsLytdPct: input.ytdVsLytdPct,
        ar: input.ar,
        arOverdue: input.arOverdue,
        arOverduePct: input.arOverduePct,
        workingCapital: input.workingCapital,
        fillRate: input.fillRate,
        backorderRate: input.backorderRate,
        shortValue: input.shortValue,
        atRiskSkus: input.atRiskSkus,
        openOrders: input.openOrders,
        agedOpenOrders: input.agedOpenOrders,
        agedOpenSales: input.agedOpenSales,
        expiringQuotes: input.expiringQuotes,
        expiringQuoteDollars: input.expiringQuoteDollars,
        overdueOpenPos: input.overdueOpenPos,
        openPoCount: input.openPoCount,
        exceptions: exceptions.map(function (row) {
          return {
            id: row.id,
            title: row.title,
            metric: row.metric,
            why: row.why,
            action: row.action,
          };
        }),
        drivers: brief.drivers,
        actions: brief.actions.map(function (row) {
          return row.label;
        }),
        forecasts: (predictions || []).slice(0, 3).map(function (row) {
          return {
            type: row.type,
            title: row.title,
            forecast: row.forecast,
            confidence: row.confidence,
            action: row.action,
          };
        }),
      },
      null,
      2
    )
  );
}

export function sanitizePolishedHeadline(text: string, health: string, fallback: string) {
  let cleaned = String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .trim();
  if (cleaned.charAt(0) === "{") {
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && parsed.headline) cleaned = String(parsed.headline);
    } catch (_e) {}
  }
  cleaned = cleaned
    .replace(/[*_#>`]/g, "")
    .replace(/^["'\s]+|["'\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  if (cleaned.length > 420) return fallback;
  const words = cleaned.split(" ");
  if (words.length > 50) cleaned = capWords(cleaned, 45);
  const lower = cleaned.toLowerCase();
  const healthBit = String(health || "").trim().toLowerCase();
  if (healthBit && healthBit !== "healthy" && /^\s*healthy\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/^\s*healthy\.?\s*/i, "");
    cleaned = (health + ". " + cleaned).replace(/\s+/g, " ").trim();
    return cleaned;
  }
  const hasHealthWord =
    (healthBit && lower.indexOf(healthBit) >= 0) ||
    lower.indexOf("healthy") >= 0 ||
    lower.indexOf("mixed") >= 0 ||
    lower.indexOf("strained") >= 0 ||
    lower.indexOf("unscored") >= 0 ||
    lower.indexOf("at risk") >= 0 ||
    lower.indexOf("needs attention") >= 0;
  if (!hasHealthWord && health) {
    cleaned = health + ". " + cleaned;
  }
  return cleaned;
}
