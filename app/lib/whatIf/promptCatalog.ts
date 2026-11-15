import {
  isGlWhatIfKind,
  isOpenOrderWhatIfKind,
  isQuoteWhatIfKind,
  isReturnsWhatIfKind,
  type WhatIfScenario,
} from "./scenario";

export type AmountId =
  | "gpPts"
  | "salesPct"
  | "costDownPct"
  | "days"
  | "cancelPct"
  | "costPct"
  | "convertPct"
  | "pricePct"
  | "retReducePct"
  | "retImprovePct"
  | "retCapRate"
  | "retIncreasePct"
  | "retWorstPct"
  | "glSalesPct"
  | "glOpexPct"
  | "glGmPts"
  | "glLargestPct"
  | "glCfoPct";

export type Amounts = Record<AmountId, number>;

export type PromptInput = {
  id: AmountId;
  label: string;
  suffix: string;
  min: number;
  max: number;
  defaultValue: number;
};

export type NameInput = {
  label: string;
  placeholder: string;
};

export type DashPrompt = {
  id: string;
  title: string;
  blurb: string;
  scenario: (x: number, name?: string) => WhatIfScenario;
  input?: PromptInput;
  nameInput?: NameInput;
};

export type PromptSection = {
  heading: string;
  blurb: string;
  prompts: DashPrompt[];
  dest: string;
  action: string;
};

export type WhatIfCategory = {
  id: string;
  name: string;
  path: string;
  blurb: string;
};

/** Hub cards. Append Inventory, Purchasing, and later workspaces here. */
export const WHAT_IF_CATEGORIES: WhatIfCategory[] = [
  {
    id: "invoice",
    name: "Invoice",
    path: "/what-if/invoice",
    blurb: "GP, prices, sales, and costs. Rebuilds Overview, Margin, Trends, and the rest of Invoice.",
  },
  {
    id: "open-orders",
    name: "Open Orders",
    path: "/what-if/open-orders",
    blurb: "The live order book, plus Backorders, Quotes, and Customer Breakdown.",
  },
  {
    id: "returns",
    name: "Returns",
    path: "/what-if/returns",
    blurb: "Return dollars, rate versus sales, customers, products, and branches.",
  },
  {
    id: "gl",
    name: "GL",
    path: "/what-if/gl",
    blurb: "Product sales, operating expenses, P&L budget, gross margin, and cash from operations.",
  },
];

export const DEFAULT_AMOUNTS: Amounts = {
  gpPts: 5,
  salesPct: 10,
  costDownPct: 2,
  days: 90,
  cancelPct: 25,
  costPct: 5,
  convertPct: 20,
  pricePct: 3,
  retReducePct: 20,
  retImprovePct: 30,
  retCapRate: 5,
  retIncreasePct: 15,
  retWorstPct: 25,
  glSalesPct: 10,
  glOpexPct: 10,
  glGmPts: 2,
  glLargestPct: 15,
  glCfoPct: 10,
};

export const INVOICE_EXAMPLES = [
  "What if my GP was 5 points higher, how would it impact sales?",
  "What if prices were 3% higher?",
  "What if sales were 10% higher and margin stayed the same?",
  "What if costs dropped 2%?",
];

export const OPEN_ORDER_EXAMPLES = [
  "What if we clear orders older than 90 days?",
  "What if we cancel 25% of backorders?",
  "What if we convert 20% of open quotes?",
  "What if we raise prices by 3%?",
];

export const RETURNS_EXAMPLES = [
  "What if we reduced total returns by 20%?",
  "What if our top 5 returned products improved by 30%?",
  "What if every customer had a return rate below 5%?",
  "What if Acme reduced returns to the company average?",
  "What if all returns from the worst-performing branch dropped by 25%?",
  "What if returns increased 15% next quarter?",
];

export const GL_EXAMPLES = [
  "What if product sales were 10% higher?",
  "What if operating expenses dropped 10%?",
  "What if we hit budget on every P&L line?",
  "What if gross margin improved 2 points?",
  "What if the largest expense line dropped 15%?",
  "What if cash from operations increased 10%?",
];

export const INVOICE_PROMPTS: DashPrompt[] = [
  {
    id: "inv-gp",
    title: "GP X points higher",
    blurb: "Product cost stays. Selling price and merchandise sales move.",
    input: { id: "gpPts", label: "Points", suffix: "pts", min: 1, max: 80, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "gp-points", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-price",
    title: "Prices X% higher",
    blurb: "Selling prices move. Product cost stays.",
    input: { id: "pricePct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 3 },
    scenario: function (x) {
      return { kind: "price-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-sales",
    title: "Sales X% higher, margin stays",
    blurb: "Merchandise sales and GP dollars move together. GP% stays.",
    input: { id: "salesPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "sales-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-cost-down",
    title: "Costs drop X%",
    blurb: "Product cost falls. Selling prices stay, so GP rises.",
    input: { id: "costDownPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 2 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: -x, hold: "cost" };
    },
  },
];

export const OPEN_ORDER_PROMPTS: DashPrompt[] = [
  {
    id: "clear-older",
    title: "Clear orders older than X days",
    blurb: "Aged open orders past the cutoff leave the book.",
    input: { id: "days", label: "Days", suffix: "days", min: 1, max: 730, defaultValue: 90 },
    scenario: function (x) {
      return { kind: "oo-clear-older", amount: x, hold: "cost" };
    },
  },
  {
    id: "cancel-bo",
    title: "Cancel X% of backorders",
    blurb: "Backorder dollars and qty drop by that percent. Shippable stays.",
    input: { id: "cancelPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "oo-cancel-bo", amount: x, hold: "cost" };
    },
  },
  {
    id: "cost-up",
    title: "Increase costs by X%",
    blurb: "Open merchandise stays. Gross profit absorbs the extra cost.",
    input: { id: "costPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "ship-shippable",
    title: "Ship all shippable orders",
    blurb: "Shippable work leaves the open book. Backorders remain.",
    scenario: function () {
      return { kind: "oo-ship-shippable", amount: 1, hold: "cost" };
    },
  },
  {
    id: "lose-largest",
    title: "Lose largest customer",
    blurb: "The top open-order account is removed from the book.",
    scenario: function () {
      return { kind: "oo-lose-largest", amount: 1, hold: "cost" };
    },
  },
  {
    id: "prioritize-margin",
    title: "Prioritize highest-margin orders",
    blurb: "At-or-above house GP% ships first. The leftover book is below-house margin.",
    scenario: function () {
      return { kind: "oo-prioritize-margin", amount: 1, hold: "cost" };
    },
  },
  {
    id: "warehouse-capacity",
    title: "Increase warehouse capacity",
    blurb: "Every backorder becomes shippable. Open dollars stay; the BO report clears.",
    scenario: function () {
      return { kind: "oo-warehouse-capacity", amount: 1, hold: "cost" };
    },
  },
  {
    id: "supplier-delay",
    title: "Simulate supplier delays",
    blurb: "Shippable turns into backorder. Aging shifts one bucket older.",
    scenario: function () {
      return { kind: "oo-supplier-delay", amount: 1, hold: "cost" };
    },
  },
];

export const BACKORDER_PROMPTS: DashPrompt[] = [
  {
    id: "bo-cancel",
    title: "Cancel X% of backorders",
    blurb: "BO $ and qty drop by that percent. Shippable work is unchanged.",
    input: { id: "cancelPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "oo-cancel-bo", amount: x, hold: "cost" };
    },
  },
  {
    id: "bo-warehouse",
    title: "Increase warehouse capacity",
    blurb: "Every backorder becomes shippable. The Backorder Report clears.",
    scenario: function () {
      return { kind: "oo-warehouse-capacity", amount: 1, hold: "cost" };
    },
  },
  {
    id: "bo-supplier",
    title: "Simulate supplier delays",
    blurb: "Shippable turns into backorder on the open book. BO lines stay.",
    scenario: function () {
      return { kind: "oo-supplier-delay", amount: 1, hold: "cost" };
    },
  },
  {
    id: "bo-cost",
    title: "Increase costs by X%",
    blurb: "Backorder selling dollars stay. Gross profit absorbs the extra cost.",
    input: { id: "costPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: x, hold: "cost" };
    },
  },
];

export const QUOTE_PROMPTS: DashPrompt[] = [
  {
    id: "quote-convert",
    title: "Convert X% of open quotes",
    blurb: "That share of open quotes moves to converted. Quoted $ stays; open $ drops.",
    input: { id: "convertPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "quote-convert", amount: x, hold: "cost" };
    },
  },
  {
    id: "quote-lose",
    title: "Lose largest customer",
    blurb: "The top quote account leaves the book.",
    scenario: function () {
      return { kind: "oo-lose-largest", amount: 1, hold: "cost" };
    },
  },
  {
    id: "quote-cost",
    title: "Increase costs by X%",
    blurb: "Quoted selling dollars stay. Gross profit absorbs the extra cost.",
    input: { id: "costPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "quote-price",
    title: "Raise prices by X%",
    blurb: "Quoted dollars move with price. Product cost stays.",
    input: { id: "pricePct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 3 },
    scenario: function (x) {
      return { kind: "price-pct", amount: x, hold: "cost" };
    },
  },
];

export const CUSTOMER_PROMPTS: DashPrompt[] = [
  {
    id: "cust-lose",
    title: "Lose largest customer",
    blurb: "The top quote customer is removed from the ranking.",
    scenario: function () {
      return { kind: "oo-lose-largest", amount: 1, hold: "cost" };
    },
  },
  {
    id: "cust-convert",
    title: "Convert X% of open quotes",
    blurb: "Fulfillment rises by that share of each customer's still-open quotes.",
    input: { id: "convertPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "quote-convert", amount: x, hold: "cost" };
    },
  },
  {
    id: "cust-cost",
    title: "Increase costs by X%",
    blurb: "Quote dollars stay. Gross profit absorbs the extra cost.",
    input: { id: "costPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "cust-price",
    title: "Raise prices by X%",
    blurb: "Average quote $ and ranked quote dollars move with price.",
    input: { id: "pricePct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 3 },
    scenario: function (x) {
      return { kind: "price-pct", amount: x, hold: "cost" };
    },
  },
];

export const RETURNS_PROMPTS: DashPrompt[] = [
  {
    id: "ret-reduce",
    title: "Reduce total returns by X%",
    blurb: "Every return line scales down. Gross sales stay.",
    input: { id: "retReducePct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "ret-pct", amount: -x, hold: "cost" };
    },
  },
  {
    id: "ret-top",
    title: "Top 5 returned products improve X%",
    blurb: "Only the five highest return-$ SKUs drop. The rest of the book stays.",
    input: { id: "retImprovePct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 30 },
    scenario: function (x) {
      return { kind: "ret-top-products", amount: x, hold: "cost" };
    },
  },
  {
    id: "ret-cap",
    title: "Every customer below X% return rate",
    blurb: "Accounts above the cap are pulled down to it. Gross sales stay.",
    input: { id: "retCapRate", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "ret-cap-rate", amount: x, hold: "cost" };
    },
  },
  {
    id: "ret-company",
    title: "Company to the company average",
    blurb: "Type a customer. Their return rate moves to the house average.",
    nameInput: { label: "Company", placeholder: "Customer name" },
    scenario: function (_x, name) {
      return { kind: "ret-company-avg", amount: 1, hold: "cost", name: String(name || "").trim() };
    },
  },
  {
    id: "ret-branch",
    title: "Worst branch returns drop X%",
    blurb: "The branch with the most return $ is scaled down. Other branches stay.",
    input: { id: "retWorstPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "ret-worst-branch", amount: x, hold: "cost" };
    },
  },
  {
    id: "ret-increase",
    title: "Returns increase X% next quarter",
    blurb: "The current window scales up. Dates do not shift.",
    input: { id: "retIncreasePct", label: "Percent", suffix: "%", min: 1, max: 500, defaultValue: 15 },
    scenario: function (x) {
      return { kind: "ret-pct", amount: x, hold: "cost" };
    },
  },
];

export const GL_PROMPTS: DashPrompt[] = [
  {
    id: "gl-sales",
    title: "Product sales X% higher",
    blurb: "Product sales on the P&L move. Cost of sales stays until you change it.",
    input: { id: "glSalesPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "gl-sales-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-opex",
    title: "Operating expenses drop X%",
    blurb: "Every operating-expense line scales down. Revenue stays.",
    input: { id: "glOpexPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "gl-opex-pct", amount: -x, hold: "cost" };
    },
  },
  {
    id: "gl-budget",
    title: "Hit budget on every P&L line",
    blurb: "Actual YTD moves to budget where a budget exists. Prior year stays.",
    scenario: function () {
      return { kind: "gl-hit-budget", amount: 1, hold: "cost" };
    },
  },
  {
    id: "gl-gm",
    title: "Gross margin X points higher",
    blurb: "Product sales stay. Cost of sales moves so GL gross margin rises.",
    input: { id: "glGmPts", label: "Points", suffix: "pts", min: 1, max: 80, defaultValue: 2 },
    scenario: function (x) {
      return { kind: "gl-gm-points", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-largest",
    title: "Largest expense line drops X%",
    blurb: "Only the biggest operating-expense line scales down. The rest of opex stays.",
    input: { id: "glLargestPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 15 },
    scenario: function (x) {
      return { kind: "gl-largest-opex", amount: x, hold: "cost" };
    },
  },
];

export const GL_CASH_FLOW_PROMPTS: DashPrompt[] = [
  {
    id: "gl-cfo",
    title: "Cash from operations X% higher",
    blurb: "Operating cash scales up. Investing and financing stay. Ending cash moves with operations.",
    input: { id: "glCfoPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "gl-cfo-pct", amount: x, hold: "cost" };
    },
  },
];

export const INVOICE_SECTIONS: PromptSection[] = [
  {
    heading: "Invoice",
    blurb: "Rebuilds Overview, Margin, Trends, products, customers, states, and ship via. Type a number where the prompt needs X.",
    prompts: INVOICE_PROMPTS,
    dest: "/what-if/invoice/overview",
    action: "Rebuild invoice",
  },
];

export const OPEN_ORDER_SECTIONS: PromptSection[] = [
  {
    heading: "Open Orders",
    blurb: "Rebuilds the Open Orders book. Type a number where the prompt needs X.",
    prompts: OPEN_ORDER_PROMPTS,
    dest: "/what-if/open-orders/orders",
    action: "Rebuild open orders",
  },
  {
    heading: "Backorders",
    blurb: "Rebuilds the Backorder Report from the same live BO lines.",
    prompts: BACKORDER_PROMPTS,
    dest: "/what-if/open-orders/backorders",
    action: "Rebuild backorders",
  },
  {
    heading: "Quotes",
    blurb: "Rebuilds quoted dollars, open quotes, and conversion.",
    prompts: QUOTE_PROMPTS,
    dest: "/what-if/open-orders/quotes",
    action: "Rebuild quotes",
  },
  {
    heading: "Customer Breakdown",
    blurb: "Rebuilds ranked quote customers, fulfillment, and average quote $.",
    prompts: CUSTOMER_PROMPTS,
    dest: "/what-if/open-orders/customer-breakdown",
    action: "Rebuild customer breakdown",
  },
];

export const RETURNS_SECTIONS: PromptSection[] = [
  {
    heading: "Returns",
    blurb: "Rebuilds Overview, Lines, Customers, and Products. Type a number where the prompt needs X, or a company name.",
    prompts: RETURNS_PROMPTS,
    dest: "/what-if/returns/overview",
    action: "Rebuild returns",
  },
];

export const GL_SECTIONS: PromptSection[] = [
  {
    heading: "GL",
    blurb: "Rebuilds Overview, P&L, and Financial Ratios. Type a number where the prompt needs X.",
    prompts: GL_PROMPTS,
    dest: "/what-if/gl/overview",
    action: "Rebuild GL",
  },
  {
    heading: "Cash Flow",
    blurb: "Rebuilds cash from operations on the Cash Flow statement.",
    prompts: GL_CASH_FLOW_PROMPTS,
    dest: "/what-if/gl/cash-flow",
    action: "Rebuild cash flow",
  },
];

export function destForScenario(scenario: WhatIfScenario) {
  if (isGlWhatIfKind(scenario.kind)) return destForGlQuestion(scenario) || "/what-if/gl/overview";
  if (isReturnsWhatIfKind(scenario.kind)) return "/what-if/returns/overview";
  if (isQuoteWhatIfKind(scenario.kind)) return "/what-if/open-orders/quotes";
  if (isOpenOrderWhatIfKind(scenario.kind)) return "/what-if/open-orders/orders";
  return "/what-if/invoice/overview";
}

export function destForInvoiceQuestion(scenario: WhatIfScenario) {
  if (
    isQuoteWhatIfKind(scenario.kind) ||
    isOpenOrderWhatIfKind(scenario.kind) ||
    isReturnsWhatIfKind(scenario.kind) ||
    isGlWhatIfKind(scenario.kind)
  ) {
    return null;
  }
  return "/what-if/invoice/overview";
}

export function destForReturnsQuestion(scenario: WhatIfScenario) {
  if (isReturnsWhatIfKind(scenario.kind)) return "/what-if/returns/overview";
  return null;
}

export function destForGlQuestion(scenario: WhatIfScenario) {
  if (scenario.kind === "gl-cfo-pct") return "/what-if/gl/cash-flow";
  if (isGlWhatIfKind(scenario.kind)) return "/what-if/gl/overview";
  return null;
}

export function destForOpenOrderQuestion(scenario: WhatIfScenario) {
  if (isQuoteWhatIfKind(scenario.kind)) return "/what-if/open-orders/quotes";
  if (isOpenOrderWhatIfKind(scenario.kind)) return "/what-if/open-orders/orders";
  if (isReturnsWhatIfKind(scenario.kind) || isGlWhatIfKind(scenario.kind)) return null;
  if (
    scenario.kind === "price-pct" ||
    scenario.kind === "cost-pct" ||
    scenario.kind === "sales-pct" ||
    scenario.kind === "volume-pct"
  ) {
    return "/what-if/open-orders/orders";
  }
  return null;
}

export function isWhatIfPromptLanding(pathname: string) {
  return (
    pathname === "/what-if/invoice" ||
    pathname === "/what-if/open-orders" ||
    pathname === "/what-if/returns" ||
    pathname === "/what-if/gl"
  );
}
