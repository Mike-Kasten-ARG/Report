// @ts-nocheck

export type ExecutiveException = {
  id: string;
  severity: number;
  title: string;
  detail: string;
  action: string;
  href: string;
};

function compact(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(0) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function capWords(text: string, max: number) {
  const parts = String(text || "").trim().split(/\s+/);
  if (parts.length <= max) return parts.join(" ");
  return parts.slice(0, max).join(" ");
}

export function isSyncGapZero(amount: number, ytd: number) {
  return !(Number(amount) > 0) && Number(ytd) > 0;
}

function healthLabel(score: number, exceptions: ExecutiveException[]) {
  if (exceptions.length && exceptions[0].severity >= 80) return "Strained";
  if (score >= 60 && (!exceptions.length || exceptions[0].severity < 55)) return "Healthy";
  if (score >= 45) return "Mixed";
  return "Strained";
}

export function buildExecutiveExceptions(input: any): ExecutiveException[] {
  const rows: ExecutiveException[] = [];
  const ytd = Number(input.ytd) || 0;
  const syncGapMonth = !!input.syncGapMonth;

  const gradeScore = Number(input.gradeScore);
  const gradeLetter = String(input.gradeLetter || "");
  if (Number.isFinite(gradeScore) && gradeScore < 50) {
    rows.push({
      id: "sales-grade",
      severity: Math.min(95, 55 + (50 - gradeScore)),
      title: "Sales grade " + (gradeLetter || "F"),
      detail:
        "Sales scorecard is " +
        gradeLetter +
        " (" +
        gradeScore.toFixed(1) +
        "/100) versus last year.",
      action: "Open the Sales Scorecard and see which metric is dragging the mix.",
      href: input.hrefs.salesScorecard,
    });
  }

  const ytdPct = Number(input.ytdVsLytdPct);
  if (Number.isFinite(ytdPct) && ytdPct <= -0.05 && ytd > 0) {
    rows.push({
      id: "ytd",
      severity: Math.min(92, 40 + Math.abs(ytdPct) * 120),
      title: "YTD behind last year",
      detail:
        "YTD sales " +
        compact(ytd) +
        " are " +
        (ytdPct * 100).toFixed(1) +
        "% vs LYTD " +
        compact(Number(input.lytd) || 0) +
        ".",
      action: "Open Invoice Overview and check salesman / branch mix.",
      href: input.hrefs.invoiceOverview,
    });
  }

  const mom = input.momDelta;
  if (
    !syncGapMonth &&
    mom != null &&
    Number.isFinite(Number(mom)) &&
    Number(mom) <= -5
  ) {
    rows.push({
      id: "sales-mom",
      severity: Math.min(80, 35 + Math.abs(Number(mom))),
      title: "Score slipped vs last month",
      detail: "Calendar-month sales score is " + Number(mom).toFixed(1) + " pts vs last month.",
      action: "Open the Sales Scorecard Last month view.",
      href: input.hrefs.salesScorecard,
    });
  }

  const arOverduePct = Number(input.arOverduePct) || 0;
  const arOverdue = Number(input.arOverdue) || 0;
  if (arOverduePct >= 0.15 && arOverdue > 0) {
    rows.push({
      id: "ar-overdue",
      severity: Math.min(98, 35 + arOverduePct * 70),
      title: "Overdue AR",
      detail:
        compact(arOverdue) +
        " overdue (" +
        (arOverduePct * 100).toFixed(0) +
        "% of open AR " +
        compact(Number(input.ar) || 0) +
        ").",
      action: "Work AR Open overdue invoices.",
      href: input.hrefs.arOpen,
    });
  }

  const shortValue = Number(input.shortValue) || 0;
  const atRiskSkus = Number(input.atRiskSkus) || 0;
  if (shortValue > 25000 || atRiskSkus >= 25) {
    rows.push({
      id: "inventory-shorts",
      severity: Math.min(88, 30 + shortValue / 80000 + Math.min(20, atRiskSkus / 10)),
      title: "Inventory shorts",
      detail:
        compact(shortValue) +
        " short across " +
        atRiskSkus.toLocaleString("en-US") +
        " at-risk SKUs.",
      action: "Cover Inventory Shorts — A items first.",
      href: input.hrefs.inventoryShorts,
    });
  }

  const fillRate = input.fillRate;
  if (fillRate != null && Number.isFinite(Number(fillRate)) && Number(fillRate) < 0.9) {
    const pct = Number(fillRate) * 100;
    rows.push({
      id: "ops-fill",
      severity: Math.min(86, 40 + (90 - pct) * 1.4),
      title: "Fill rate",
      detail: "Ops fill is " + pct.toFixed(1) + "% of qty ordered this period.",
      action: "Open Operations fill & rates and backorders.",
      href: input.hrefs.opsOverview,
    });
  }

  const quoteCount = Number(input.expiringQuotes) || 0;
  const quoteDollars = Number(input.expiringQuoteDollars) || 0;
  if (quoteCount > 0 && quoteDollars > 0) {
    rows.push({
      id: "quotes",
      severity: Math.min(75, 22 + Math.min(40, quoteDollars / 25000) + Math.min(12, quoteCount / 8)),
      title: "Quotes expiring",
      detail:
        quoteCount.toLocaleString("en-US") +
        " open quotes totaling " +
        compact(quoteDollars) +
        " expire in 14 days.",
      action: "Work Open Quotes expiring in 14 days.",
      href: input.hrefs.quotesExpiring,
    });
  }

  rows.sort(function (a, b) {
    if (b.severity !== a.severity) return b.severity - a.severity;
    return a.id < b.id ? -1 : 1;
  });
  return rows.slice(0, 5);
}

function pickPositive(input: any, exceptions: ExecutiveException[]) {
  const ytdPct = Number(input.ytdVsLytdPct);
  if (Number.isFinite(ytdPct) && ytdPct >= 0.03) {
    return "YTD sales are " + (ytdPct * 100).toFixed(1) + "% ahead of last year.";
  }
  const fillRate = input.fillRate;
  if (fillRate != null && Number(fillRate) >= 0.92) {
    return "Fill rate is holding at " + (Number(fillRate) * 100).toFixed(1) + "%.";
  }
  const wc = Number(input.workingCapital) || 0;
  if (wc > 0) {
    return (
      "Working capital (AR + inventory − AP) is " +
      compact(wc) +
      " with inventory " +
      compact(Number(input.inventoryValue) || 0) +
      " against AP " +
      compact(Number(input.ap) || 0) +
      "."
    );
  }
  if (!exceptions.length) return "No single fire on the exception list.";
  return "The books still have " + compact(Number(input.ytd) || 0) + " billed year to date.";
}

export function fallbackMorningBrief(input: any, exceptions: ExecutiveException[]) {
  const label = healthLabel(Number(input.gradeScore) || 0, exceptions);
  const top = exceptions[0];
  const risk = top
    ? "Biggest risk: " + top.detail
    : "Biggest risk: nothing is flashing — keep watching collections, fill, and quotes.";
  const positive = "One positive: " + pickPositive(input, exceptions);
  const actions: string[] = [];
  const n = Math.min(3, exceptions.length);
  for (let i = 0; i < n; i++) {
    actions.push(String(i + 1) + ") " + exceptions[i].action);
  }
  if (!actions.length) {
    actions.push("1) Stay on collections, fill, and quote follow-up.");
  }
  if (input.syncGapYesterday || input.syncGapMonth) {
    // Mention lag only as context, never as a sales collapse.
    return capWords(
      label +
        ". " +
        risk +
        " " +
        positive +
        " Actions: " +
        actions.join(" ") +
        " Invoice extract looks behind (yesterday/MTD at $0) — do not read that as a sales crash.",
      100
    );
  }
  return capWords(label + ". " + risk + " " + positive + " Actions: " + actions.join(" "), 100);
}

export function morningBriefPrompt(input: any, exceptions: ExecutiveException[]) {
  return (
    "You are Mike, the MCubed BI analyst for an electrical wholesale distributor. Write a CEO morning brief.\n\n" +
    "Structure exactly, in this order:\n" +
    "1) A one-word label: Healthy, Mixed, or Strained.\n" +
    "2) Biggest risk: one sentence from the exception list.\n" +
    "3) One positive: one sentence.\n" +
    "4) Actions: up to three numbered items that match the exception actions.\n\n" +
    "Hard rules: max 100 words. Use ONLY these numbers. No markdown headings. " +
    "If syncGapYesterday or syncGapMonth is true, yesterday/MTD/current-month zeros are extract lag — NEVER call that a sales crisis or collapse.\n\n" +
    JSON.stringify(
      {
        asOf: input.asOf,
        gradeLetter: input.gradeLetter,
        gradeScore: input.gradeScore,
        momDelta: input.momDelta,
        ytd: input.ytd,
        lytd: input.lytd,
        ytdVsLytdPct: input.ytdVsLytdPct,
        ar: input.ar,
        arOverdue: input.arOverdue,
        arOverduePct: input.arOverduePct,
        ap: input.ap,
        inventoryValue: input.inventoryValue,
        workingCapital: input.workingCapital,
        fillRate: input.fillRate,
        shortValue: input.shortValue,
        atRiskSkus: input.atRiskSkus,
        expiringQuotes: input.expiringQuotes,
        expiringQuoteDollars: input.expiringQuoteDollars,
        syncGapYesterday: input.syncGapYesterday,
        syncGapMonth: input.syncGapMonth,
        exceptions: exceptions,
      },
      null,
      2
    )
  );
}
