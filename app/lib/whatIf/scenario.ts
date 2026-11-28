import {
  isApWhatIfKind,
  isArWhatIfKind,
  isGlWhatIfKind,
  isInvWhatIfKind,
  isOpenOrderWhatIfKind,
  isOpsWhatIfKind,
  isPoWhatIfKind,
  isQuoteWhatIfKind,
  isReturnsWhatIfKind,
  roundPct,
  WHAT_IF_KINDS,
  type WhatIfHold,
  type WhatIfKind,
  type WhatIfScenario,
  type WhatIfSlice,
} from "./apply";

export {
  isApWhatIfKind,
  isArWhatIfKind,
  isGlWhatIfKind,
  isInvWhatIfKind,
  isOpenOrderWhatIfKind,
  isOpsWhatIfKind,
  isPoWhatIfKind,
  isQuoteWhatIfKind,
  isReturnsWhatIfKind,
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export type { WhatIfHold, WhatIfKind, WhatIfScenario, WhatIfSlice };

function trimNum(n: number) {
  const rounded = Math.round(Math.abs(n) * 100) / 100;
  return String(rounded);
}

export function moneyWords(n: number) {
  const rounded = Math.round(Number(n) || 0);
  const sign = rounded < 0 ? "-" : "";
  return sign + "$" + Math.abs(rounded).toLocaleString("en-US");
}

export function whatIfWindowLabel(year: number | null, month: number | null) {
  if (year && month && month >= 1 && month <= 12) return MONTHS[month - 1] + " " + year;
  if (year) return String(year);
  return "the invoice window on screen";
}

function amountAllowed(kind: WhatIfKind, amount: number) {
  if (!Number.isFinite(amount)) return false;
  if (kind === "gp-target") return amount >= -200 && amount <= 99;
  if (kind === "gp-points") return amount !== 0 && amount >= -80 && amount <= 80;
  if (kind === "oo-clear-older") return amount >= 1 && amount <= 730;
  if (kind === "oo-cancel-bo" || kind === "quote-convert" || kind === "ret-top-products" || kind === "ret-worst-branch") {
    return amount > 0 && amount <= 100;
  }
  if (kind === "ret-cap-rate") return amount > 0 && amount <= 100;
  if (
    kind === "ret-pct" ||
    kind === "gl-sales-pct" ||
    kind === "gl-opex-pct" ||
    kind === "gl-payroll-pct" ||
    kind === "gl-cogs-pct" ||
    kind === "gl-rev-gm"
  ) {
    return amount !== 0 && amount >= -90 && amount <= 500;
  }
  if (kind === "gl-gm-points") return amount !== 0 && amount >= -80 && amount <= 80;
  if (kind === "gl-top-opex" || kind === "gl-inv-pct") return amount > 0 && amount <= 100;
  if (kind === "gl-dso-days" || kind === "gl-dpo-days" || kind === "ar-days-faster" || kind === "ap-dpo-days" || kind === "ap-dpo-target") {
    return amount >= 1 && amount <= 365;
  }
  if (kind === "ar-top-overdue") return amount >= 1 && amount <= 12;
  if (kind === "inv-short-top") return amount >= 1 && amount <= 50;
  if (kind === "inv-buy-amt") return amount >= 0 && amount <= 5000000;
  if (kind === "inv-receive-po") return amount > 0;
  if (kind === "inv-gmroi-target") return amount > 0 && amount <= 20;
  if (kind === "inv-gm-points") return amount !== 0 && amount >= -80 && amount <= 80;
  if (kind === "inv-short-pct" || kind === "inv-value-pct") return amount > 0 && amount <= 100;
  if (kind === "inv-demand-pct") return amount !== 0 && amount >= -90 && amount <= 500;
  if (kind === "ops-fill-target") return amount >= 1 && amount <= 100;
  if (kind === "ops-bo-older") return amount >= 1 && amount <= 730;
  if (kind === "ops-bo-top") return amount >= 1 && amount <= 50;
  if (kind === "ops-whse-ex" || kind === "ops-fill-stock") return amount > 0;
  if (kind === "ops-bo-pct" || kind === "ops-writer-pct" || kind === "ops-cycle-delay") {
    return amount > 0 && amount <= 100;
  }
  if (kind === "po-older") return amount >= 1 && amount <= 730;
  if (kind === "po-delay-days") return amount >= 1 && amount <= 365;
  if (kind === "po-commit-amt") return amount >= 0 && amount <= 5000000;
  if (kind === "po-no-promise") return amount > 0;
  if (kind === "po-open-pct" || kind === "po-top-price" || kind === "po-receive-pct") {
    return amount > 0 && amount <= 100;
  }
  if (kind === "po-activity-pct") return amount !== 0 && amount >= -90 && amount <= 500;
  if (
    kind === "ar-collect-pct" ||
    kind === "ar-overdue-pct" ||
    kind === "ar-largest-pct" ||
    kind === "ar-overdue-share" ||
    kind === "ar-ontime-pct" ||
    kind === "ap-pay-pct" ||
    kind === "ap-overdue-pay" ||
    kind === "ap-discount-capture" ||
    kind === "ap-discount-pct"
  ) {
    return amount > 0 && amount <= 100;
  }
  if (kind === "gl-ar-amt" || kind === "gl-debt-amt" || kind === "gl-capex-amt" || kind === "gl-op-profit-amt") {
    return amount >= 1 && amount <= 1000000000;
  }
  if (
    kind === "oo-ship-shippable" ||
    kind === "oo-lose-largest" ||
    kind === "oo-prioritize-margin" ||
    kind === "oo-warehouse-capacity" ||
    kind === "oo-supplier-delay" ||
    kind === "ret-company-avg"
  ) {
    return amount > 0;
  }
  return amount !== 0 && amount >= -90 && amount <= 500;
}

export function encodeWhatIf(scenario: WhatIfScenario) {
  const amount = String(Math.round(scenario.amount * 100) / 100);
  let code = scenario.kind + ":" + amount;
  if (scenario.kind === "gp-points" || scenario.kind === "gp-target") {
    code += ":" + (scenario.hold === "sales" ? "sales" : "cost");
  }
  const name = String(scenario.name || "").trim();
  if (name) code += ":n:" + encodeURIComponent(name);
  return code;
}

const WHAT_IF_PARAM = new RegExp(
  "^(" + WHAT_IF_KINDS.join("|") + "):(-?\\d+(?:\\.\\d+)?)(?::(cost|sales))?(?::n:([^]*))?$"
);

export function parseWhatIfParam(raw: string | null | undefined): WhatIfScenario | null {
  const text = String(raw || "").trim();
  const match = WHAT_IF_PARAM.exec(text);
  if (!match) return null;
  const kind = match[1] as WhatIfKind;
  const amount = Number(match[2]);
  if (!amountAllowed(kind, amount)) return null;
  let name = "";
  if (match[4]) {
    try {
      name = decodeURIComponent(match[4]);
    } catch {
      name = match[4];
    }
  }
  const scenario: WhatIfScenario = {
    kind: kind,
    amount: amount,
    hold: match[3] === "sales" ? "sales" : "cost",
  };
  if (name) scenario.name = name;
  return scenario;
}

export function scenarioFromRequest(request: Request): WhatIfScenario | null {
  try {
    return parseWhatIfParam(new URL(request.url).searchParams.get("whatIf"));
  } catch {
    return null;
  }
}

function direction(window: string, amount: number) {
  const neg = /lower|less|down|decrease|decreased|drop|dropped|cut|reduc|cheaper|decline|fell|falling/.test(window);
  const pos = /higher|more|up|increase|increased|raise|raised|above|gain|grew|growth/.test(window);
  if (neg && !pos) return -Math.abs(amount);
  return Math.abs(amount);
}

function classify(
  question: string,
  window: string,
  amount: number,
  unit: string,
  hold: WhatIfHold
): WhatIfScenario | null {
  const pointsUnit = /point|pts/.test(unit);
  const pctUnit = /%|percent/.test(unit);
  const gpHere = /gross profit|\bgp\b|margin/.test(window);
  const gpQuestion = /gross profit|\bgp\b|margin/.test(question);
  const marginHeld = /margin (stays|stay|stayed|unchanged)|same margin|gp stays|gross profit stays|margin rate stay/.test(
    question
  );
  const dirWord = /higher|lower|more|less|up|down|increase|decrease|raise|raised|drop|dropped|cut|reduc|gain|grew|fell/.test(
    window
  );
  const price = /\bprices?\b/.test(window);
  const cost = /\bcosts?\b/.test(window);
  const volume = /\bvolume\b|\bunits?\b|\bqty\b|quantit/.test(window);
  const sales = /\bsales\b|merchandise|\brevenue\b/.test(window);

  if (pointsUnit && (gpHere || gpQuestion)) {
    return { kind: "gp-points", amount: direction(window, amount), hold: hold };
  }
  if (!marginHeld && gpHere && pctUnit && dirWord) {
    return { kind: "gp-points", amount: direction(window, amount), hold: hold };
  }
  if (!marginHeld && gpHere && pctUnit && !dirWord) {
    return { kind: "gp-target", amount: Math.abs(amount), hold: hold };
  }
  if (!marginHeld && gpHere && !pctUnit && dirWord) {
    return { kind: "gp-points", amount: direction(window, amount), hold: hold };
  }
  if (price) return { kind: "price-pct", amount: direction(window, amount), hold: "cost" };
  if (cost) return { kind: "cost-pct", amount: direction(window, amount), hold: "cost" };
  if (volume) return { kind: "volume-pct", amount: direction(window, amount), hold: "cost" };
  if (sales && pctUnit) return { kind: "sales-pct", amount: direction(window, amount), hold: "cost" };
  return null;
}

function parseReturnsQuestion(q: string, original: string): WhatIfScenario | null {
  const reduced = /reduc(?:e|ed|ing)\s+(?:total\s+)?returns?\s+by\s+(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (reduced) return { kind: "ret-pct", amount: -Number(reduced[1]), hold: "cost" };
  const increased =
    /returns?\s+increas(?:e|ed|ing)\s+(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /increas(?:e|ed|ing)\s+returns?\s+(?:by\s+)?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (increased) return { kind: "ret-pct", amount: Number(increased[1]), hold: "cost" };
  const top = /top\s+\d+\s+returned products?.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (top) return { kind: "ret-top-products", amount: Number(top[1]), hold: "cost" };
  const cap =
    /every customer.{0,60}return rate.{0,24}(?:below|under|at most|less than)\s+(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /return rate below\s+(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (cap) return { kind: "ret-cap-rate", amount: Number(cap[1]), hold: "cost" };
  const company = /what if\s+(.+?)\s+reduc(?:e|ed)\s+returns?\s+to\s+(?:the\s+)?company average/i.exec(original);
  if (company) {
    const name = String(company[1] || "")
      .replace(/^we\s+/i, "")
      .trim();
    if (name) return { kind: "ret-company-avg", amount: 1, hold: "cost", name: name };
  }
  const branch =
    /worst-performing branch dropped by\s+(\d+(?:\.\d+)?)/.exec(q) ||
    /returns from the worst(?:-performing)? branch dropped by\s+(\d+(?:\.\d+)?)/.exec(q);
  if (branch) return { kind: "ret-worst-branch", amount: Number(branch[1]), hold: "cost" };
  return null;
}

function parseDollars(raw: string, unit?: string) {
  const n = Math.abs(Number(raw));
  const u = String(unit || "").toLowerCase();
  if (u === "million" || u === "m") return n * 1000000;
  if (u === "thousand" || u === "k") return n * 1000;
  return n;
}

function wordCount(raw: string, fallback: number) {
  const n = String(raw || "").toLowerCase();
  if (n === "five") return 5;
  if (n === "ten") return 10;
  if (n === "twenty") return 20;
  const parsed = Number(n);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseOpsQuestion(q: string): WhatIfScenario | null {
  const fill =
    /fill rate[\s\S]{0,48}?to\s+(\d+(?:\.\d+)?)/.exec(q) ||
    /increased (?:our )?fill rate(?: from [\s\S]{0,24})?to\s+(\d+(?:\.\d+)?)/.exec(q);
  if (fill) return { kind: "ops-fill-target", amount: Math.abs(Number(fill[1])), hold: "cost" };

  const boPct =
    /reduc(?:e|ed)\s+(?:our )?backordered quantities by\s+(\d+(?:\.\d+)?)/.exec(q) ||
    /reduc(?:e|ed)\s+(?:our )?backorders? by\s+(\d+(?:\.\d+)?)/.exec(q);
  if (boPct) return { kind: "ops-bo-pct", amount: Math.abs(Number(boPct[1])), hold: "cost" };

  const older = /cleared? (?:every |all )?(?:outstanding )?backorders? older than\s+(\d+)/.exec(q);
  if (older) return { kind: "ops-bo-older", amount: Number(older[1]), hold: "cost" };

  const top =
    /top\s+(\d+|twenty|ten)\s+backordered products/.exec(q) ||
    /(\d+|twenty|ten)\s+largest backordered products/.exec(q) ||
    /(\d+|twenty|ten)\s+backordered products were fully replenished/.exec(q);
  if (top) return { kind: "ops-bo-top", amount: wordCount(top[1], 20), hold: "cost" };

  const writers =
    /(?:every|each|all) writers? processed\s+(\d+(?:\.\d+)?)\s*% more/.exec(q) ||
    /writers? processed\s+(\d+(?:\.\d+)?)\s*% more orders/.exec(q);
  if (writers) return { kind: "ops-writer-pct", amount: Math.abs(Number(writers[1])), hold: "cost" };

  const cycle =
    /shipping delays? over (?:three|3) days[^0-9]{0,40}(\d+(?:\.\d+)?)/.exec(q) ||
    /reduced shipping delays? over (?:three|3) days by\s+(\d+(?:\.\d+)?)/.exec(q);
  if (cycle) return { kind: "ops-cycle-delay", amount: Math.abs(Number(cycle[1])), hold: "cost" };

  if (/eliminat(?:e|ed) all (?:\d+\s+)?warehouse exception/.test(q)) {
    return { kind: "ops-whse-ex", amount: 1, hold: "cost" };
  }

  if (
    /maximi[sz]ed? fulfillment using inventory/.test(q) ||
    /fulfillment using inventory already on hand/.test(q) ||
    /all available inventory was allocated/.test(q) ||
    /allocated to outstanding customer orders/.test(q)
  ) {
    return { kind: "ops-fill-stock", amount: 1, hold: "cost" };
  }

  return null;
}

function parseInvQuestion(q: string): WhatIfScenario | null {
  const top =
    /replenish(?:ed)? (?:our )?(\d+|twenty|ten)\s+highest-value (?:inventory )?shortages/.exec(q) ||
    /(\d+|twenty|ten)\s+highest-value inventory shortages/.exec(q);
  if (top) return { kind: "inv-short-top", amount: wordCount(top[1], 20), hold: "cost" };

  const shortPct =
    /eliminat(?:e|ed)\s+(\d+(?:\.\d+)?)\s*%[^0-9]{0,48}shortage/.exec(q) ||
    /reduced inventory shortages by\s+(\d+(?:\.\d+)?)/.exec(q);
  if (shortPct) return { kind: "inv-short-pct", amount: Math.abs(Number(shortPct[1])), hold: "cost" };

  const spend =
    /(?:spend|spent|invest(?:ed)?)[^0-9]{0,40}\$?\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?[^0-9]{0,48}(?:inventory|shortage)/.exec(q) ||
    /next \$?\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?[^0-9]{0,32}(?:on )?inventory/.exec(q) ||
    /\$?\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?[^0-9]{0,24}against (?:the )?shortage/.exec(q);
  if (spend) return { kind: "inv-buy-amt", amount: parseDollars(spend[1], spend[2]), hold: "cost" };

  if (/received? all outstanding purchase orders/.test(q) || /receive outstanding pos? today/.test(q)) {
    return { kind: "inv-receive-po", amount: 1, hold: "cost" };
  }

  const value =
    /(?:total )?inventory value[^0-9]{0,40}(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /reduced total inventory(?: value)? by\s+(\d+(?:\.\d+)?)/.exec(q);
  if (value) return { kind: "inv-value-pct", amount: Math.abs(Number(value[1])), hold: "cost" };

  const gmroi =
    /gmroi[^0-9]{0,40}to\s+(\d+(?:\.\d+)?)/.exec(q) || /raised? gmroi to\s+(\d+(?:\.\d+)?)/.exec(q);
  if (gmroi) return { kind: "inv-gmroi-target", amount: Math.abs(Number(gmroi[1])), hold: "cost" };

  const gm =
    /gross margin[^0-9]{0,48}(\d+(?:\.\d+)?).{0,60}inventory/.exec(q) ||
    /inventory.{0,48}gross margin[^0-9]{0,24}(\d+(?:\.\d+)?)/.exec(q);
  if (gm && /point|pts|improved|higher|lower|while/.test(q)) {
    return { kind: "inv-gm-points", amount: direction(q, Number(gm[1])), hold: "cost" };
  }

  const demand =
    /(?:12[- ]week )?demand (?:increased|increase[d]?|up|higher)\s+(\d+(?:\.\d+)?)/.exec(q) ||
    /demand[^0-9]{0,24}(\d+(?:\.\d+)?)\s*%.{0,24}higher/.exec(q);
  if (demand) return { kind: "inv-demand-pct", amount: direction(q, Number(demand[1])), hold: "cost" };

  return null;
}

function parseArQuestion(q: string): WhatIfScenario | null {
  const overduePct =
    /collect(?:ed|ing)?\s+(\d+(?:\.\d+)?)\s*%.{0,48}overdue/.exec(q) ||
    /(\d+(?:\.\d+)?)\s*%\s+of\s+(?:our\s+)?overdue invoices/.exec(q);
  if (overduePct) return { kind: "ar-overdue-pct", amount: Math.abs(Number(overduePct[1])), hold: "cost" };

  const collect =
    /collect(?:ed|ing)?\s+(\d+(?:\.\d+)?)\s*%.{0,48}(?:outstanding|receivable)/.exec(q) ||
    /(\d+(?:\.\d+)?)\s*%\s+of\s+(?:all\s+)?outstanding receivables/.exec(q);
  if (collect) return { kind: "ar-collect-pct", amount: Math.abs(Number(collect[1])), hold: "cost" };

  const top =
    /((?:\d+|five|ten))\s+largest overdue customers?/.exec(q) ||
    /top\s+(\d+)\s+overdue customers?/.exec(q);
  if (top) return { kind: "ar-top-overdue", amount: wordCount(top[1], 5), hold: "cost" };

  const largest = /largest overdue customer[^0-9]{0,40}(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (largest) return { kind: "ar-largest-pct", amount: Math.abs(Number(largest[1])), hold: "cost" };

  const share =
    /overdue (?:receivables?|ar|balances?)[^0-9]{0,40}to\s+(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /reduced overdue[^0-9]{0,40}to\s+(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (share) return { kind: "ar-overdue-share", amount: Math.abs(Number(share[1])), hold: "cost" };

  const onTime = /on-?time payment rate[\s\S]{0,80}to\s+(\d+(?:\.\d+)?)/.exec(q);
  if (onTime) return { kind: "ar-ontime-pct", amount: Math.abs(Number(onTime[1])), hold: "cost" };

  const dso =
    /(?:days sales outstanding|\bdso\b)[^0-9]{0,32}(\d+)\s*days?/.exec(q) ||
    /days to pay[^0-9]{0,24}(\d+)\s*days? faster/.exec(q);
  if (dso) return { kind: "ar-days-faster", amount: Math.abs(Number(dso[1])), hold: "cost" };
  return null;
}

function parseApQuestion(q: string): WhatIfScenario | null {
  const captureAll = /captur(?:e|ed)\s+(?:all|100%\s+of)\s+available.{0,24}discounts?/.exec(q);
  if (captureAll) return { kind: "ap-discount-capture", amount: 100, hold: "cost" };
  const capture = /captur(?:e|ed)\s+(\d+(?:\.\d+)?)\s*%[^0-9]{0,40}discounts?/.exec(q);
  if (capture) return { kind: "ap-discount-capture", amount: Math.abs(Number(capture[1])), hold: "cost" };

  const cut =
    /vendors? reduced[^0-9]{0,40}discounts?[^0-9]{0,16}(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /available discounts?[^0-9]{0,24}(?:down|reduced|by)\s+(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (cut) return { kind: "ap-discount-pct", amount: Math.abs(Number(cut[1])), hold: "cost" };

  const target =
    /average days to pay[\s\S]{0,48}to\s+(\d+)/.exec(q) ||
    /days to pay (?:set to|to)\s+(\d+)/.exec(q);
  if (target) return { kind: "ap-dpo-target", amount: Math.abs(Number(target[1])), hold: "cost" };

  const later =
    /days to pay[^0-9]{0,24}(?:increased|extended|\+)\s*(?:by\s*)?(\d+)\s*days?/.exec(q) ||
    /(?:increased|extended) (?:our )?days to pay[^0-9]{0,16}(\d+)\s*days?/.exec(q);
  if (later) return { kind: "ap-dpo-days", amount: Math.abs(Number(later[1])), hold: "cost" };

  if (/paid all outstanding vendor invoices/.test(q) || /paid all outstanding (?:ap|payables?)/.test(q)) {
    return { kind: "ap-pay-pct", amount: 100, hold: "cost" };
  }
  const payPct =
    /reduced outstanding (?:ap|payables?|vendor invoices?)[^0-9]{0,16}(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /paid (\d+(?:\.\d+)?)\s*% of outstanding/.exec(q);
  if (payPct) return { kind: "ap-pay-pct", amount: Math.abs(Number(payPct[1])), hold: "cost" };

  if (/paid all overdue vendor invoices/.test(q) || /paid all overdue (?:ap|payables?)/.test(q)) {
    return { kind: "ap-overdue-pay", amount: 100, hold: "cost" };
  }
  const overduePct = /paid (\d+(?:\.\d+)?)\s*% of overdue/.exec(q);
  if (overduePct) return { kind: "ap-overdue-pay", amount: Math.abs(Number(overduePct[1])), hold: "cost" };
  return null;
}

function parseGlQuestion(q: string): WhatIfScenario | null {
  const topOpex =
    /(?:five|5) largest operating expenses?.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /five largest (?:operating )?expenses?.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (topOpex) return { kind: "gl-top-opex", amount: Math.abs(Number(topOpex[1])), hold: "cost" };

  const payroll = /payroll.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (payroll) return { kind: "gl-payroll-pct", amount: direction(q, Number(payroll[1])), hold: "cost" };

  const cogs = /(?:cost of goods sold|cogs)\b.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (cogs) return { kind: "gl-cogs-pct", amount: direction(q, Number(cogs[1])), hold: "cost" };

  const revGm =
    /revenue.{0,80}current gross margin/.exec(q) || /(?:\d+(?:\.\d+)?)\s*%.{0,40}current gross margin/.exec(q);
  if (revGm) {
    const pct = /(\d+(?:\.\d+)?)\s*%/.exec(q);
    if (pct) return { kind: "gl-rev-gm", amount: direction(q, Number(pct[1])), hold: "cost" };
  }

  const opProfit = /(?:operating profit|operating income).{0,48}?\$?\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?/.exec(q);
  if (opProfit) return { kind: "gl-op-profit-amt", amount: parseDollars(opProfit[1], opProfit[2]), hold: "cost" };

  const ar = /accounts receivable.{0,48}?\$?\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?/.exec(q);
  if (ar) return { kind: "gl-ar-amt", amount: parseDollars(ar[1], ar[2]), hold: "cost" };

  const inv = /inventory.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (inv) return { kind: "gl-inv-pct", amount: Math.abs(Number(inv[1])), hold: "cost" };

  const dso =
    /(?:invoices?|customers?).{0,40}?(\d+)\s*days? faster/.exec(q) ||
    /customers? paid.{0,48}?(\d+)\s*days?/.exec(q);
  if (dso) return { kind: "gl-dso-days", amount: Math.abs(Number(dso[1])), hold: "cost" };

  const dpo =
    /supplier payment terms.{0,48}?(\d+)\s*days?/.exec(q) ||
    /(?:days payable|dpo).{0,24}?(\d+)\s*days?/.exec(q);
  if (dpo) return { kind: "gl-dpo-days", amount: Math.abs(Number(dpo[1])), hold: "cost" };

  const debt =
    /(?:paid down|pay down|pay off).{0,32}?\$?\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?.{0,24}debt/.exec(q) ||
    /debt.{0,24}(?:paid down|pay down).{0,16}?\$?\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?/.exec(q);
  if (debt) return { kind: "gl-debt-amt", amount: parseDollars(debt[1], debt[2]), hold: "cost" };

  const capex =
    /(?:purchased|purchase|bought|buy).{0,32}?\$?\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?.{0,40}(?:equipment|ppe|fixed assets)/.exec(
      q
    );
  if (capex) return { kind: "gl-capex-amt", amount: parseDollars(capex[1], capex[2]), hold: "cost" };

  const nextQ =
    /sales.{0,48}?(\d+(?:\.\d+)?)\s*%.{0,32}next quarter/.exec(q) ||
    /sales (?:declined|decreased|fell|drop(?:ped)?).{0,24}(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (nextQ) return { kind: "gl-sales-pct", amount: direction(q, Number(nextQ[1])), hold: "cost" };

  const productSales =
    /product sales.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q) || /net sales.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (productSales) {
    return { kind: "gl-sales-pct", amount: direction(q, Number(productSales[1])), hold: "cost" };
  }
  const opex =
    /operating expenses?.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q) || /\bopex\b.{0,24}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (opex) return { kind: "gl-opex-pct", amount: direction(q, Number(opex[1])), hold: "cost" };
  const gm = /gross margin.{0,48}?(\d+(?:\.\d+)?)\s*(?:percentage points|percent|points|pts)?/.exec(q);
  if (gm && /point|pts|improved|higher|lower|declin/.test(q)) {
    return { kind: "gl-gm-points", amount: direction(q, Number(gm[1])), hold: "cost" };
  }
  return null;
}

function parseOpenOrderQuestion(q: string): WhatIfScenario | null {
  const older = /(?:clear|cancel|drop|remove|close)\s+(?:open\s+)?orders?\s+older\s+than\s+(\d+)\s*days?/.exec(q);
  if (older) return { kind: "oo-clear-older", amount: Number(older[1]), hold: "cost" };
  const cancelBo = /cancel\s+(\d+(?:\.\d+)?)\s*%?\s*(?:percent\s+)?of\s+backorders?/.exec(q);
  if (cancelBo) return { kind: "oo-cancel-bo", amount: Number(cancelBo[1]), hold: "cost" };
  if (/ship all shippable|ship(?:ped)? all (?:the )?shippable/.test(q)) {
    return { kind: "oo-ship-shippable", amount: 1, hold: "cost" };
  }
  if (/lose (?:the )?largest customer|largest customer (?:walks|leaves|gone)/.test(q)) {
    return { kind: "oo-lose-largest", amount: 1, hold: "cost" };
  }
  if (/prioritize (?:the )?highest-?margin|highest margin orders first/.test(q)) {
    return { kind: "oo-prioritize-margin", amount: 1, hold: "cost" };
  }
  if (/increase warehouse capacity|more warehouse capacity/.test(q)) {
    return { kind: "oo-warehouse-capacity", amount: 1, hold: "cost" };
  }
  if (/simulat(?:e|ing) supplier delays?|supplier delays?/.test(q) && /what if|simulat/.test(q)) {
    return { kind: "oo-supplier-delay", amount: 1, hold: "cost" };
  }
  if (/supplier delays?/.test(q) && /simulat/.test(q)) {
    return { kind: "oo-supplier-delay", amount: 1, hold: "cost" };
  }
  const convertQuotes = /convert\s+(\d+(?:\.\d+)?)\s*%?\s*(?:percent\s+)?of\s+(?:open\s+)?quotes?/.exec(q);
  if (convertQuotes) return { kind: "quote-convert", amount: Number(convertQuotes[1]), hold: "cost" };
  return null;
}

function parsePoQuestion(q: string): WhatIfScenario | null {
  const commit =
    /reduc(?:e|ed)\s+(?:purchasing )?commitments? by\s+\$?\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?/.exec(q) ||
    /reduc(?:e|ed)\s+outstanding purchase orders by\s+\$\s*(\d+(?:\.\d+)?)\s*(million|thousand|[mk])?/.exec(q);
  if (commit) return { kind: "po-commit-amt", amount: parseDollars(commit[1], commit[2]), hold: "cost" };

  const openPct =
    /reduc(?:e|ed)\s+open purchase order value by\s+(\d+(?:\.\d+)?)/.exec(q) ||
    /reduc(?:e|ed)\s+(?:our )?(?:open |outstanding )?purchase orders? by\s+(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (openPct) return { kind: "po-open-pct", amount: Math.abs(Number(openPct[1])), hold: "cost" };

  const older =
    /(?:eliminat(?:e|ed)|closed?|canceled?)\s+(?:all )?purchase orders older than\s+(\d+)/.exec(q);
  if (older) return { kind: "po-older", amount: Number(older[1]), hold: "cost" };

  const topPrice =
    /top (?:five|5) vendors?[^0-9]{0,48}(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /negotiated? (?:a )?(\d+(?:\.\d+)?)%\s+(?:discount|lower prices).{0,48}top (?:five|5)/.exec(q) ||
    /(\d+(?:\.\d+)?)%\s+lower prices from (?:our )?top (?:five|5)/.exec(q);
  if (topPrice) return { kind: "po-top-price", amount: Math.abs(Number(topPrice[1])), hold: "cost" };

  const delay = /largest supplier delayed[^0-9]{0,48}(\d+)\s*days/.exec(q);
  if (delay) return { kind: "po-delay-days", amount: Number(delay[1]), hold: "cost" };

  const activityUp = /increased monthly purchasing activity by\s+(\d+(?:\.\d+)?)/.exec(q);
  if (activityUp) return { kind: "po-activity-pct", amount: Math.abs(Number(activityUp[1])), hold: "cost" };
  const activityDown = /reduced monthly purchasing activity by\s+(\d+(?:\.\d+)?)/.exec(q);
  if (activityDown) return { kind: "po-activity-pct", amount: -Math.abs(Number(activityDown[1])), hold: "cost" };

  const receivePct = /received? (\d+(?:\.\d+)?)%\s+of (?:our )?outstanding purchase order/.exec(q);
  if (receivePct) return { kind: "po-receive-pct", amount: Math.abs(Number(receivePct[1])), hold: "cost" };

  if (
    /eliminat(?:e|ed) all purchase orders without (?:promised )?delivery dates/.test(q) ||
    /eliminat(?:e|ed) all purchase orders with no promise/.test(q)
  ) {
    return { kind: "po-no-promise", amount: 1, hold: "cost" };
  }

  return null;
}

/** Plain-English what-if. "Impact on sales" keeps cost fixed so merchandise sales move. */
export function parseWhatIfQuestion(text: string): WhatIfScenario | null {
  const original = String(text || "").replace(/,/g, "");
  const q = original.toLowerCase();
  if (!q.trim()) return null;
  const returns = parseReturnsQuestion(q, original);
  if (returns && amountAllowed(returns.kind, returns.amount)) return returns;
  const ar = parseArQuestion(q);
  if (ar && amountAllowed(ar.kind, ar.amount)) return ar;
  const ap = parseApQuestion(q);
  if (ap && amountAllowed(ap.kind, ap.amount)) return ap;
  const po = parsePoQuestion(q);
  if (po && amountAllowed(po.kind, po.amount)) return po;
  const ops = parseOpsQuestion(q);
  if (ops && amountAllowed(ops.kind, ops.amount)) return ops;
  const inv = parseInvQuestion(q);
  if (inv && amountAllowed(inv.kind, inv.amount)) return inv;
  const gl = parseGlQuestion(q);
  if (gl && amountAllowed(gl.kind, gl.amount)) return gl;
  const openOrder = parseOpenOrderQuestion(q);
  if (openOrder && amountAllowed(openOrder.kind, openOrder.amount)) return openOrder;
  const hold: WhatIfHold =
    /same sales|sales stay|sales stayed|sales unchanged|without changing sales|hold sales|prices stay|price stayed|selling price stays|selling prices stay/.test(
      q
    )
      ? "sales"
      : "cost";

  const re = /(\d+(?:\.\d+)?)\s*(%|percentage points|percent|points|pts)?/g;
  let match: RegExpExecArray | null;
  let best: WhatIfScenario | null = null;
  while ((match = re.exec(q))) {
    const amount = Number(match[1]);
    const unit = match[2] || "";
    const window = q.slice(Math.max(0, match.index - 70), Math.min(q.length, match.index + match[0].length + 70));
    const scenario = classify(q, window, amount, unit, hold);
    if (!scenario || !amountAllowed(scenario.kind, scenario.amount)) continue;
    if (!best || scenario.kind === "gp-points" || scenario.kind === "gp-target") best = scenario;
  }
  return best;
}

function pointsPhrase(amount: number) {
  const n = trimNum(amount);
  const unit = Math.abs(amount) === 1 ? "point" : "points";
  return n + " " + unit + (amount < 0 ? " lower" : " higher");
}

function pctPhrase(amount: number) {
  return trimNum(amount) + "%" + (amount < 0 ? " lower" : " higher");
}

export function whatIfAssumption(scenario: WhatIfScenario) {
  if (scenario.kind === "gp-points") {
    if (scenario.hold === "sales") {
      return (
        "If gross profit were " +
        pointsPhrase(scenario.amount) +
        " and sales stayed the same, the difference would come out of product cost."
      );
    }
    return (
      "If gross profit were " +
      pointsPhrase(scenario.amount) +
      " and product cost stayed the same, the selling price would move."
    );
  }
  if (scenario.kind === "gp-target") {
    const rate = trimNum(scenario.amount) + "%";
    if (scenario.hold === "sales") {
      return "If gross profit were " + rate + " and sales stayed the same, the difference would come out of product cost.";
    }
    return "If gross profit were " + rate + " and product cost stayed the same, the selling price would move.";
  }
  if (scenario.kind === "price-pct") {
    return "If selling prices were " + pctPhrase(scenario.amount) + " and product cost stayed the same.";
  }
  if (scenario.kind === "cost-pct") {
    return "If product cost were " + pctPhrase(scenario.amount) + " and selling prices stayed the same.";
  }
  if (scenario.kind === "volume-pct") {
    return "If units sold were " + pctPhrase(scenario.amount) + " and prices stayed the same.";
  }
  if (scenario.kind === "oo-clear-older") {
    return "If we cleared open orders older than " + trimNum(scenario.amount) + " days.";
  }
  if (scenario.kind === "oo-cancel-bo") {
    return "If we cancelled " + trimNum(scenario.amount) + "% of backorders.";
  }
  if (scenario.kind === "oo-ship-shippable") {
    return "If every shippable order left the open book.";
  }
  if (scenario.kind === "oo-lose-largest") {
    return "If the largest open-order customer went away.";
  }
  if (scenario.kind === "oo-prioritize-margin") {
    return "If we shipped highest-margin orders first, leaving below-house-margin work on the open book.";
  }
  if (scenario.kind === "oo-warehouse-capacity") {
    return "If warehouse capacity rose enough to pick every backorder (they become shippable).";
  }
  if (scenario.kind === "oo-supplier-delay") {
    return "If supplier delays turned shippable orders into backorders and aged the book one bucket.";
  }
  if (scenario.kind === "quote-convert") {
    return "If we converted " + trimNum(scenario.amount) + "% of open quotes.";
  }
  if (scenario.kind === "ret-pct") {
    return "If total returns were " + pctPhrase(scenario.amount) + " in this window.";
  }
  if (scenario.kind === "ret-top-products") {
    return "If the top 5 returned products improved by " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "ret-cap-rate") {
    return "If every customer’s return rate stayed at or below " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "ret-company-avg") {
    const who = String(scenario.name || "that company").trim() || "that company";
    return "If " + who + " reduced returns to the company average.";
  }
  if (scenario.kind === "ret-worst-branch") {
    return "If returns from the worst-performing branch dropped by " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "gl-sales-pct") {
    return "If product sales were " + pctPhrase(scenario.amount) + " and the P&L margin rate stayed the same on those lines.";
  }
  if (scenario.kind === "gl-opex-pct") {
    return "If operating expenses were " + pctPhrase(scenario.amount) + ".";
  }
  if (scenario.kind === "gl-gm-points") {
    return "If GL gross margin were " + pointsPhrase(scenario.amount) + " and product sales stayed the same.";
  }
  if (scenario.kind === "gl-top-opex") {
    return "If the five largest operating-expense lines dropped by " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "gl-payroll-pct") {
    return "If payroll expenses were " + pctPhrase(scenario.amount) + ".";
  }
  if (scenario.kind === "gl-cogs-pct") {
    return "If cost of goods sold were " + pctPhrase(scenario.amount) + ".";
  }
  if (scenario.kind === "gl-rev-gm") {
    return "If revenue were " + pctPhrase(scenario.amount) + " at the current gross-margin rate.";
  }
  if (scenario.kind === "gl-dso-days") {
    return "If customers paid their invoices " + trimNum(scenario.amount) + " days faster.";
  }
  if (scenario.kind === "gl-ar-amt") {
    return "If accounts receivable decreased by " + moneyWords(scenario.amount) + " through collections.";
  }
  if (scenario.kind === "gl-inv-pct") {
    return "If inventory decreased by " + trimNum(scenario.amount) + "% through sales or liquidation.";
  }
  if (scenario.kind === "gl-dpo-days") {
    return "If supplier payment terms increased by " + trimNum(scenario.amount) + " days.";
  }
  if (scenario.kind === "gl-debt-amt") {
    return "If we paid down " + moneyWords(scenario.amount) + " in debt.";
  }
  if (scenario.kind === "gl-capex-amt") {
    return "If we purchased " + moneyWords(scenario.amount) + " in new equipment.";
  }
  if (scenario.kind === "gl-op-profit-amt") {
    return "If we improved operating profit by " + moneyWords(scenario.amount) + " by cutting operating expenses.";
  }
  if (scenario.kind === "ar-collect-pct") {
    return "If we collected " + trimNum(scenario.amount) + "% of outstanding receivables today.";
  }
  if (scenario.kind === "ar-overdue-pct") {
    return "If we collected " + trimNum(scenario.amount) + "% of overdue invoices.";
  }
  if (scenario.kind === "ar-top-overdue") {
    return "If our " + trimNum(scenario.amount) + " largest overdue customers paid their balances in full.";
  }
  if (scenario.kind === "ar-largest-pct") {
    return "If our largest overdue customer paid " + trimNum(scenario.amount) + "% of their outstanding balance.";
  }
  if (scenario.kind === "ar-overdue-share") {
    return "If overdue receivables fell to " + trimNum(scenario.amount) + "% of total AR.";
  }
  if (scenario.kind === "ar-ontime-pct") {
    return "If the on-time payment rate moved to " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "ar-days-faster") {
    return "If average days sales outstanding dropped by " + trimNum(scenario.amount) + " days.";
  }
  if (scenario.kind === "ap-pay-pct") {
    return "If we paid " + trimNum(scenario.amount) + "% of outstanding vendor invoices.";
  }
  if (scenario.kind === "ap-overdue-pay") {
    return "If we paid " + trimNum(scenario.amount) + "% of overdue vendor invoices immediately.";
  }
  if (scenario.kind === "ap-dpo-days") {
    return "If average days to pay increased by " + trimNum(scenario.amount) + " days.";
  }
  if (scenario.kind === "ap-dpo-target") {
    return "If average days to pay moved to " + trimNum(scenario.amount) + " days.";
  }
  if (scenario.kind === "ap-discount-capture") {
    return "If we captured " + trimNum(scenario.amount) + "% of available early-payment discounts.";
  }
  if (scenario.kind === "ap-discount-pct") {
    return "If vendors reduced available discounts by " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "inv-short-top") {
    return "If we replenished the " + trimNum(scenario.amount) + " highest-value inventory shortages.";
  }
  if (scenario.kind === "inv-short-pct") {
    return "If we eliminated " + trimNum(scenario.amount) + "% of shortage dollars.";
  }
  if (scenario.kind === "inv-buy-amt") {
    return "If we spent " + moneyWords(scenario.amount) + " against the shortage gap, dollar for dollar.";
  }
  if (scenario.kind === "inv-receive-po") {
    return "If outstanding purchase orders arrived today.";
  }
  if (scenario.kind === "inv-value-pct") {
    return "If total inventory value fell " + trimNum(scenario.amount) + "% and on-hand stock moved with it.";
  }
  if (scenario.kind === "inv-gmroi-target") {
    return "If GMROI moved to " + trimNum(scenario.amount) + " by changing stock while 12-week GP stayed put.";
  }
  if (scenario.kind === "inv-gm-points") {
    return "If inventory gross margin were " + pointsPhrase(scenario.amount) + " and stock stayed the same.";
  }
  if (scenario.kind === "inv-demand-pct") {
    return "If 12-week demand were " + pctPhrase(scenario.amount) + " and on-hand stock stayed the same.";
  }
  if (scenario.kind === "ops-fill-target") {
    return "If invoiced fill rate moved to " + trimNum(scenario.amount) + "% (qty shipped ÷ qty ordered). Open-order aging does not move.";
  }
  if (scenario.kind === "ops-bo-pct") {
    return "If invoiced backorder quantities fell " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "ops-bo-older") {
    return "If we cleared every backorder older than " + trimNum(scenario.amount) + " days on the Operations backorder book.";
  }
  if (scenario.kind === "ops-bo-top") {
    return "If the " + trimNum(scenario.amount) + " largest backordered products were fully replenished.";
  }
  if (scenario.kind === "ops-writer-pct") {
    return "If every writer processed " + trimNum(scenario.amount) + "% more orders. This is orders and lines, not a staffing-hours model.";
  }
  if (scenario.kind === "ops-cycle-delay") {
    return (
      "If invoice-to-ship delays over three days fell " +
      trimNum(scenario.amount) +
      "%. Open-order fulfillment time does not move."
    );
  }
  if (scenario.kind === "ops-whse-ex") {
    return "If every warehouse exception SKU were cleared.";
  }
  if (scenario.kind === "ops-fill-stock") {
    return "If available on-hand stock were allocated to outstanding customer backorders.";
  }
  if (scenario.kind === "po-open-pct") {
    return "If open purchase-order value fell " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "po-older") {
    return "If we closed purchase orders older than " + trimNum(scenario.amount) + " days.";
  }
  if (scenario.kind === "po-commit-amt") {
    return "If purchasing commitments fell " + moneyWords(scenario.amount) + ".";
  }
  if (scenario.kind === "po-top-price") {
    return "If the five largest vendors reduced prices by " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "po-delay-days") {
    return (
      "If the largest supplier delayed open purchase orders by " +
      trimNum(scenario.amount) +
      " days. Live sales orders do not move."
    );
  }
  if (scenario.kind === "po-activity-pct") {
    return "If monthly purchasing activity were " + pctPhrase(scenario.amount) + ".";
  }
  if (scenario.kind === "po-receive-pct") {
    return "If we received " + trimNum(scenario.amount) + "% of outstanding purchase-order quantities.";
  }
  if (scenario.kind === "po-no-promise") {
    return "If every purchase order without a promised delivery date left the late-inbound book.";
  }
  return "If merchandise sales were " + pctPhrase(scenario.amount) + " and the margin rate stayed the same.";
}

export function whatIfLabel(scenario: WhatIfScenario) {
  if (scenario.kind === "gp-points") return "Gross profit " + pointsPhrase(scenario.amount);
  if (scenario.kind === "gp-target") return "Gross profit at " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "price-pct") return "Prices " + pctPhrase(scenario.amount);
  if (scenario.kind === "cost-pct") return "Product cost " + pctPhrase(scenario.amount);
  if (scenario.kind === "volume-pct") return "Units " + pctPhrase(scenario.amount);
  if (scenario.kind === "oo-clear-older") return "Clear orders older than " + trimNum(scenario.amount) + " days";
  if (scenario.kind === "oo-cancel-bo") return "Cancel " + trimNum(scenario.amount) + "% of backorders";
  if (scenario.kind === "oo-ship-shippable") return "Ship all shippable orders";
  if (scenario.kind === "oo-lose-largest") return "Lose largest customer";
  if (scenario.kind === "oo-prioritize-margin") return "Prioritize highest-margin orders";
  if (scenario.kind === "oo-warehouse-capacity") return "Increase warehouse capacity";
  if (scenario.kind === "oo-supplier-delay") return "Simulate supplier delays";
  if (scenario.kind === "quote-convert") return "Convert " + trimNum(scenario.amount) + "% of open quotes";
  if (scenario.kind === "ret-pct") return "Returns " + pctPhrase(scenario.amount);
  if (scenario.kind === "ret-top-products") return "Top 5 returned products improve " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "ret-cap-rate") return "Every customer below " + trimNum(scenario.amount) + "% return rate";
  if (scenario.kind === "ret-company-avg") {
    const who = String(scenario.name || "company").trim() || "company";
    return who + " to the company average";
  }
  if (scenario.kind === "ret-worst-branch") return "Worst branch returns drop " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "gl-sales-pct") return "Product sales " + pctPhrase(scenario.amount);
  if (scenario.kind === "gl-opex-pct") return "Operating expenses " + pctPhrase(scenario.amount);
  if (scenario.kind === "gl-gm-points") return "Gross margin " + pointsPhrase(scenario.amount);
  if (scenario.kind === "gl-top-opex") return "Top 5 operating expenses drop " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "gl-payroll-pct") return "Payroll " + pctPhrase(scenario.amount);
  if (scenario.kind === "gl-cogs-pct") return "Cost of goods sold " + pctPhrase(scenario.amount);
  if (scenario.kind === "gl-rev-gm") return "Revenue " + pctPhrase(scenario.amount) + " at current gross margin";
  if (scenario.kind === "gl-dso-days") return "Customers pay " + trimNum(scenario.amount) + " days faster";
  if (scenario.kind === "gl-ar-amt") return "Accounts receivable down " + moneyWords(scenario.amount);
  if (scenario.kind === "gl-inv-pct") return "Inventory down " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "gl-dpo-days") return "Supplier terms +" + trimNum(scenario.amount) + " days";
  if (scenario.kind === "gl-debt-amt") return "Pay down " + moneyWords(scenario.amount) + " of debt";
  if (scenario.kind === "gl-capex-amt") return "Purchase " + moneyWords(scenario.amount) + " of equipment";
  if (scenario.kind === "gl-op-profit-amt") return "Operating profit up " + moneyWords(scenario.amount);
  if (scenario.kind === "ar-collect-pct") return "Collect " + trimNum(scenario.amount) + "% of outstanding AR";
  if (scenario.kind === "ar-overdue-pct") return "Collect " + trimNum(scenario.amount) + "% of overdue AR";
  if (scenario.kind === "ar-top-overdue") return "Top " + trimNum(scenario.amount) + " overdue customers pay in full";
  if (scenario.kind === "ar-largest-pct") return "Largest overdue customer pays " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "ar-overdue-share") return "Overdue AR down to " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "ar-ontime-pct") return "On-time payment rate to " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "ar-days-faster") return "DSO down " + trimNum(scenario.amount) + " days";
  if (scenario.kind === "ap-pay-pct") return "Pay " + trimNum(scenario.amount) + "% of outstanding AP";
  if (scenario.kind === "ap-overdue-pay") return "Pay " + trimNum(scenario.amount) + "% of overdue AP";
  if (scenario.kind === "ap-dpo-days") return "Days to pay +" + trimNum(scenario.amount) + " days";
  if (scenario.kind === "ap-dpo-target") return "Days to pay set to " + trimNum(scenario.amount);
  if (scenario.kind === "ap-discount-capture") return "Capture " + trimNum(scenario.amount) + "% of AP discounts";
  if (scenario.kind === "ap-discount-pct") return "Vendor discounts down " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "inv-short-top") return "Replenish top " + trimNum(scenario.amount) + " shortages";
  if (scenario.kind === "inv-short-pct") return "Shortage dollars down " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "inv-buy-amt") return "Spend " + moneyWords(scenario.amount) + " on the shortage gap";
  if (scenario.kind === "inv-receive-po") return "Receive outstanding POs today";
  if (scenario.kind === "inv-value-pct") return "Inventory value down " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "inv-gmroi-target") return "GMROI to " + trimNum(scenario.amount);
  if (scenario.kind === "inv-gm-points") return "Inventory gross margin " + pointsPhrase(scenario.amount);
  if (scenario.kind === "inv-demand-pct") return "12-week demand " + pctPhrase(scenario.amount);
  if (scenario.kind === "ops-fill-target") return "Fill rate to " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "ops-bo-pct") return "Backorders down " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "ops-bo-older") return "Clear backorders older than " + trimNum(scenario.amount) + " days";
  if (scenario.kind === "ops-bo-top") return "Replenish top " + trimNum(scenario.amount) + " backordered products";
  if (scenario.kind === "ops-writer-pct") return "Writers process " + trimNum(scenario.amount) + "% more orders";
  if (scenario.kind === "ops-cycle-delay") return "Shipping delays over 3 days down " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "ops-whse-ex") return "Eliminate warehouse exception SKUs";
  if (scenario.kind === "ops-fill-stock") return "Maximize fulfillment from on-hand stock";
  if (scenario.kind === "po-open-pct") return "Open POs down " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "po-older") return "Close POs older than " + trimNum(scenario.amount) + " days";
  if (scenario.kind === "po-commit-amt") return "Purchasing commitments down " + moneyWords(scenario.amount);
  if (scenario.kind === "po-top-price") return "Top 5 vendors " + trimNum(scenario.amount) + "% lower prices";
  if (scenario.kind === "po-delay-days") return "Largest supplier delayed " + trimNum(scenario.amount) + " days";
  if (scenario.kind === "po-activity-pct") return "Monthly purchasing " + pctPhrase(scenario.amount);
  if (scenario.kind === "po-receive-pct") return "Receive " + trimNum(scenario.amount) + "% of open PO qty";
  if (scenario.kind === "po-no-promise") return "Eliminate POs with no promise date";
  return "Sales " + pctPhrase(scenario.amount);
}

function salesLine(slice: WhatIfSlice) {
  const delta = roundPct(slice.sales - slice.actualSales);
  if (Math.abs(delta) < 1) return "Merchandise sales stay at " + moneyWords(slice.actualSales) + ".";
  const dir = delta > 0 ? "more" : "less";
  return (
    "Merchandise sales would be " +
    moneyWords(slice.sales) +
    " instead of " +
    moneyWords(slice.actualSales) +
    ", " +
    moneyWords(Math.abs(delta)) +
    " " +
    dir +
    "."
  );
}

function gpLine(slice: WhatIfSlice) {
  return (
    "Gross profit would be " +
    moneyWords(slice.gp) +
    " instead of " +
    moneyWords(slice.actualGp) +
    " (" +
    trimNum(slice.gpPct) +
    "% instead of " +
    trimNum(slice.actualGpPct) +
    "%)."
  );
}

export function describeWhatIf(input: {
  scenario: WhatIfScenario;
  windowLabel: string;
  window: WhatIfSlice;
  ytd: WhatIfSlice;
}) {
  if (
    isOpenOrderWhatIfKind(input.scenario.kind) ||
    isQuoteWhatIfKind(input.scenario.kind) ||
    isReturnsWhatIfKind(input.scenario.kind) ||
    isGlWhatIfKind(input.scenario.kind) ||
    isArWhatIfKind(input.scenario.kind) ||
    isApWhatIfKind(input.scenario.kind) ||
    isInvWhatIfKind(input.scenario.kind) ||
    isOpsWhatIfKind(input.scenario.kind) ||
    isPoWhatIfKind(input.scenario.kind)
  ) {
    return {
      label: whatIfLabel(input.scenario),
      assumption: whatIfAssumption(input.scenario),
      sentence:
        whatIfAssumption(input.scenario) +
        (isGlWhatIfKind(input.scenario.kind)
          ? " GL Overview, P&L, cash flow, and ratios rebuild with that change."
          : isArWhatIfKind(input.scenario.kind)
            ? " AR Open and AR Paid rebuild with that change."
            : isApWhatIfKind(input.scenario.kind)
              ? " AP Open and AP Payments rebuild with that change."
              : isInvWhatIfKind(input.scenario.kind)
                ? " Inventory overview, value, GMROI, and shorts rebuild with that change. Frozen MoM stays as captured."
                : isOpsWhatIfKind(input.scenario.kind)
                  ? " Fill & Rates, backorders, writers, invoice-to-ship cycle times, and warehouse readiness rebuild with that change. Open-order aging stays on Open Orders."
                  : isPoWhatIfKind(input.scenario.kind)
                    ? " Purchasing overview, open POs, vendors, receipts, and late inbound rebuild with that change. Inventory shorts stay on Inventory."
                    : isReturnsWhatIfKind(input.scenario.kind)
                      ? " Returns overview, lines, customers, and products rebuild with that change."
                      : isQuoteWhatIfKind(input.scenario.kind)
                        ? " Quotes and customer breakdown rebuild with that change."
                        : " Open orders, backorders, and customer breakdown rebuild with that change."),
    };
  }
  const parts = [
    "For " + input.windowLabel + ".",
    whatIfAssumption(input.scenario),
    salesLine(input.window),
    gpLine(input.window),
  ];
  if (Math.abs(input.window.actualSales - input.ytd.actualSales) > 1) {
    parts.push(
      "Year to date, merchandise sales would be " +
        moneyWords(input.ytd.sales) +
        " instead of " +
        moneyWords(input.ytd.actualSales) +
        "."
    );
  }
  if (input.window.note) parts.push(input.window.note);
  return {
    label: whatIfLabel(input.scenario),
    assumption: whatIfAssumption(input.scenario),
    sentence: parts.join(" "),
  };
}
