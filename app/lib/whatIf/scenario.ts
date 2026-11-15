import {
  isGlWhatIfKind,
  isOpenOrderWhatIfKind,
  isQuoteWhatIfKind,
  isReturnsWhatIfKind,
  roundPct,
  type WhatIfHold,
  type WhatIfKind,
  type WhatIfScenario,
  type WhatIfSlice,
} from "./apply";

export { isGlWhatIfKind, isOpenOrderWhatIfKind, isQuoteWhatIfKind, isReturnsWhatIfKind };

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
  if (kind === "ret-pct" || kind === "gl-sales-pct" || kind === "gl-opex-pct" || kind === "gl-cfo-pct") {
    return amount !== 0 && amount >= -90 && amount <= 500;
  }
  if (kind === "gl-gm-points") return amount !== 0 && amount >= -80 && amount <= 80;
  if (kind === "gl-largest-opex") return amount > 0 && amount <= 100;
  if (
    kind === "oo-ship-shippable" ||
    kind === "oo-lose-largest" ||
    kind === "oo-prioritize-margin" ||
    kind === "oo-warehouse-capacity" ||
    kind === "oo-supplier-delay" ||
    kind === "ret-company-avg" ||
    kind === "gl-hit-budget"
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

const WHAT_IF_PARAM =
  /^(gp-points|gp-target|sales-pct|price-pct|cost-pct|volume-pct|oo-clear-older|oo-cancel-bo|oo-ship-shippable|oo-lose-largest|oo-prioritize-margin|oo-warehouse-capacity|oo-supplier-delay|quote-convert|ret-pct|ret-top-products|ret-cap-rate|ret-company-avg|ret-worst-branch|gl-sales-pct|gl-opex-pct|gl-hit-budget|gl-gm-points|gl-largest-opex|gl-cfo-pct):(-?\d+(?:\.\d+)?)(?::(cost|sales))?(?::n:([^]*))?$/;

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

function parseGlQuestion(q: string): WhatIfScenario | null {
  const productSales =
    /product sales.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q) || /net sales.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (productSales) {
    return { kind: "gl-sales-pct", amount: direction(q, Number(productSales[1])), hold: "cost" };
  }
  const opex =
    /operating expenses?.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q) || /\bopex\b.{0,24}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (opex) return { kind: "gl-opex-pct", amount: direction(q, Number(opex[1])), hold: "cost" };
  if (/hit (?:our |the )?budget/.test(q)) return { kind: "gl-hit-budget", amount: 1, hold: "cost" };
  const gm = /gross margin.{0,48}?(\d+(?:\.\d+)?)\s*(?:percentage points|percent|points|pts)?/.exec(q);
  if (gm && /point|pts|improved|higher|lower/.test(q)) {
    return { kind: "gl-gm-points", amount: direction(q, Number(gm[1])), hold: "cost" };
  }
  const largest =
    /largest (?:operating )?expense.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /largest expense line dropped by\s+(\d+(?:\.\d+)?)/.exec(q);
  if (largest) return { kind: "gl-largest-opex", amount: Math.abs(Number(largest[1])), hold: "cost" };
  const cfo =
    /cash from operations.{0,48}?(\d+(?:\.\d+)?)\s*%/.exec(q) ||
    /cash from ops.{0,24}?(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (cfo) return { kind: "gl-cfo-pct", amount: direction(q, Number(cfo[1])), hold: "cost" };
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

/** Plain-English what-if. "Impact on sales" keeps cost fixed so merchandise sales move. */
export function parseWhatIfQuestion(text: string): WhatIfScenario | null {
  const original = String(text || "").replace(/,/g, "");
  const q = original.toLowerCase();
  if (!q.trim()) return null;
  const returns = parseReturnsQuestion(q, original);
  if (returns && amountAllowed(returns.kind, returns.amount)) return returns;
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
  if (scenario.kind === "gl-hit-budget") {
    return "If every P&L line with a budget hit that budget.";
  }
  if (scenario.kind === "gl-gm-points") {
    return "If GL gross margin were " + pointsPhrase(scenario.amount) + " and product sales stayed the same.";
  }
  if (scenario.kind === "gl-largest-opex") {
    return "If the largest operating-expense line dropped by " + trimNum(scenario.amount) + "%.";
  }
  if (scenario.kind === "gl-cfo-pct") {
    return "If cash from operations were " + pctPhrase(scenario.amount) + ".";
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
  if (scenario.kind === "gl-hit-budget") return "Hit budget on every P&L line";
  if (scenario.kind === "gl-gm-points") return "Gross margin " + pointsPhrase(scenario.amount);
  if (scenario.kind === "gl-largest-opex") return "Largest expense line drops " + trimNum(scenario.amount) + "%";
  if (scenario.kind === "gl-cfo-pct") return "Cash from operations " + pctPhrase(scenario.amount);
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
    isGlWhatIfKind(input.scenario.kind)
  ) {
    return {
      label: whatIfLabel(input.scenario),
      assumption: whatIfAssumption(input.scenario),
      sentence:
        whatIfAssumption(input.scenario) +
        (isGlWhatIfKind(input.scenario.kind)
          ? " GL Overview, P&L, cash flow, and ratios rebuild with that change."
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
