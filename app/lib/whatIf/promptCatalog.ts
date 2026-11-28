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
  | "glGmDownPts"
  | "glTopOpexPct"
  | "glPayrollPct"
  | "glCogsPct"
  | "glRevPct"
  | "glDsoDays"
  | "glArAmt"
  | "glInvPct"
  | "glDpoDays"
  | "glDebtAmt"
  | "glCapexAmt"
  | "glOpProfitAmt"
  | "arCollectPct"
  | "arOverduePct"
  | "arTopN"
  | "arLargestPct"
  | "arOverdueShare"
  | "arOntimePct"
  | "arDaysFaster"
  | "apPayPct"
  | "apOverduePayPct"
  | "apDpoDays"
  | "apDpoTarget"
  | "apDiscountCapture"
  | "apDiscountPct"
  | "invShortTop"
  | "invShortPct"
  | "invBuyAmt"
  | "invValuePct"
  | "invGmroiTarget"
  | "invGmPts"
  | "invDemandPct"
  | "opsFillTarget"
  | "opsBoPct"
  | "opsBoOlder"
  | "opsBoTop"
  | "opsWriterPct"
  | "opsCycleDelay"
  | "poOpenPct"
  | "poOlder"
  | "poCommitAmt"
  | "poTopPrice"
  | "poDelayDays"
  | "poActivityPct"
  | "poReceivePct";

export type Amounts = Record<AmountId, number>;

export type PromptInput = {
  id: AmountId;
  label: string;
  suffix: string;
  prefix?: string;
  min: number;
  max: number;
  step?: number;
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

/** Hub cards. Append later workspaces here. */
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
    blurb: "P&L profitability, working capital, debt and equipment, and a next-quarter sales view. Actuals stay as booked.",
  },
  {
    id: "ar",
    name: "AR",
    path: "/what-if/ar",
    blurb: "Collect faster, shrink overdue balances, and restate on-time rate and DSO. Actuals stay as booked.",
  },
  {
    id: "ap",
    name: "AP",
    path: "/what-if/ap",
    blurb: "Payment timing, overdue payables, and early-payment discounts. Actuals stay as booked.",
  },
  {
    id: "inventory",
    name: "Inventory",
    path: "/what-if/inventory",
    blurb: "Shortages, stock value, GMROI, and demand. The snapshot stays as booked.",
  },
  {
    id: "operations",
    name: "Operations",
    path: "/what-if/operations",
    blurb: "Fill rate, backorders, writers, invoice-to-ship time, and warehouse exceptions. Actuals stay as booked.",
  },
  {
    id: "purchasing",
    name: "Purchasing",
    path: "/what-if/purchasing",
    blurb: "Open POs, vendor prices, receipts, and late inbound. Actuals stay as booked.",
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
  glGmDownPts: 3,
  glTopOpexPct: 15,
  glPayrollPct: 5,
  glCogsPct: 5,
  glRevPct: 10,
  glDsoDays: 15,
  glArAmt: 1000000,
  glInvPct: 20,
  glDpoDays: 15,
  glDebtAmt: 500000,
  glCapexAmt: 250000,
  glOpProfitAmt: 500000,
  arCollectPct: 10,
  arOverduePct: 25,
  arTopN: 5,
  arLargestPct: 50,
  arOverdueShare: 30,
  arOntimePct: 50,
  arDaysFaster: 10,
  apPayPct: 25,
  apOverduePayPct: 100,
  apDpoDays: 15,
  apDpoTarget: 60,
  apDiscountCapture: 50,
  apDiscountPct: 50,
  invShortTop: 20,
  invShortPct: 25,
  invBuyAmt: 500000,
  invValuePct: 10,
  invGmroiTarget: 2.5,
  invGmPts: 3,
  invDemandPct: 10,
  opsFillTarget: 75,
  opsBoPct: 25,
  opsBoOlder: 180,
  opsBoTop: 20,
  opsWriterPct: 10,
  opsCycleDelay: 50,
  poOpenPct: 20,
  poOlder: 180,
  poCommitAmt: 500000,
  poTopPrice: 5,
  poDelayDays: 14,
  poActivityPct: 20,
  poReceivePct: 50,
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

export const AR_EXAMPLES = [
  "What if we collected 10% of all outstanding receivables today?",
  "What if we collected 25% of our overdue invoices?",
  "What if our five largest overdue customers paid their balances in full?",
  "What if our on-time payment rate improved from 33.81% to 50%?",
];

export const AP_EXAMPLES = [
  "What if we paid all outstanding vendor invoices today?",
  "What if we reduced outstanding AP by 25%?",
  "What if we captured 50% of available early-payment discounts?",
  "What if our average days to pay increased from 51 to 60 days?",
];

export const INVENTORY_EXAMPLES = [
  "What if we replenished our 20 highest-value inventory shortages?",
  "What if we spent $500,000 against the shortage gap?",
  "What if we reduced total inventory value by 10%?",
  "What if we raised GMROI to 2.5 by reducing stock?",
];

export const GL_EXAMPLES = [
  "What if gross margin improved by 2 percentage points?",
  "What if operating expenses decreased by 10%?",
  "What if customers paid their invoices 15 days faster?",
  "What if we paid down $500,000 in debt?",
  "What if sales declined by 10% next quarter?",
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

export const GL_PROFIT_PROMPTS: DashPrompt[] = [
  {
    id: "gl-gm",
    title: "Gross margin X points higher",
    blurb: "Product sales stay. Cost of sales moves so GL gross margin rises. Prior year and budget stay as booked.",
    input: { id: "glGmPts", label: "Points", suffix: "pts", min: 1, max: 80, defaultValue: 2 },
    scenario: function (x) {
      return { kind: "gl-gm-points", amount: x, hold: "cost" };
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
    id: "gl-top-opex",
    title: "Five largest operating expenses drop X%",
    blurb: "The five biggest operating-expense lines scale down. Other opex stays.",
    input: { id: "glTopOpexPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 15 },
    scenario: function (x) {
      return { kind: "gl-top-opex", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-payroll",
    title: "Payroll expenses up X%",
    blurb: "Payroll scales up. Other operating expenses stay.",
    input: { id: "glPayrollPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "gl-payroll-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-cogs",
    title: "Cost of goods sold up X%",
    blurb: "Cost of sales scales up. Revenue stays, so gross margin falls.",
    input: { id: "glCogsPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "gl-cogs-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-rev-gm",
    title: "Revenue up X% at current gross margin",
    blurb: "Revenue and cost of sales move together so the margin rate stays.",
    input: { id: "glRevPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "gl-rev-gm", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-op-profit",
    title: "Improve operating profit by $X",
    blurb: "Operating expenses scale down across the board until operating profit rises by X, or until opex is gone.",
    input: {
      id: "glOpProfitAmt",
      label: "Dollars",
      prefix: "$",
      suffix: "",
      min: 25000,
      max: 5000000,
      step: 25000,
      defaultValue: 500000,
    },
    scenario: function (x) {
      return { kind: "gl-op-profit-amt", amount: x, hold: "cost" };
    },
  },
];

export const GL_WORKING_CAPITAL_PROMPTS: DashPrompt[] = [
  {
    id: "gl-dso",
    title: "Customers pay invoices X days faster",
    blurb: "DSO drops by X days. Cash rises as AR converts. Current assets stay; the mix moves.",
    input: { id: "glDsoDays", label: "Days", suffix: "days", min: 1, max: 365, defaultValue: 15 },
    scenario: function (x) {
      return { kind: "gl-dso-days", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-ar",
    title: "Accounts receivable down $X",
    blurb: "Collections convert AR to cash. DSO and cash ratio move. Prior year stays.",
    input: {
      id: "glArAmt",
      label: "Dollars",
      prefix: "$",
      suffix: "",
      min: 25000,
      max: 5000000,
      step: 25000,
      defaultValue: 1000000,
    },
    scenario: function (x) {
      return { kind: "gl-ar-amt", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-inv",
    title: "Inventory down X%",
    blurb: "Inventory is liquidated into cash. Days inventory and GMROI move. Sales stay.",
    input: { id: "glInvPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "gl-inv-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-dpo",
    title: "Supplier payment terms +X days",
    blurb: "Days payable and the cash conversion cycle move. The P&L stays.",
    input: { id: "glDpoDays", label: "Days", suffix: "days", min: 1, max: 365, defaultValue: 15 },
    scenario: function (x) {
      return { kind: "gl-dpo-days", amount: x, hold: "cost" };
    },
  },
];

export const GL_BALANCE_SHEET_PROMPTS: DashPrompt[] = [
  {
    id: "gl-debt",
    title: "Pay down $X in debt",
    blurb: "Cash and notes/debt both drop, up to the cash and debt on the book. Financing cash outflow rises.",
    input: {
      id: "glDebtAmt",
      label: "Dollars",
      prefix: "$",
      suffix: "",
      min: 25000,
      max: 5000000,
      step: 25000,
      defaultValue: 500000,
    },
    scenario: function (x) {
      return { kind: "gl-debt-amt", amount: x, hold: "cost" };
    },
  },
  {
    id: "gl-capex",
    title: "Purchase $X in new equipment",
    blurb: "Cash becomes property & equipment. Investing cash outflow rises. Limited to cash on hand.",
    input: {
      id: "glCapexAmt",
      label: "Dollars",
      prefix: "$",
      suffix: "",
      min: 25000,
      max: 5000000,
      step: 25000,
      defaultValue: 250000,
    },
    scenario: function (x) {
      return { kind: "gl-capex-amt", amount: x, hold: "cost" };
    },
  },
];

export const GL_PLANNING_PROMPTS: DashPrompt[] = [
  {
    id: "gl-sales-down",
    title: "Sales decline X% next quarter",
    blurb: "Product sales scale down on the current book. Dates do not shift. Cost of sales stays until you change it.",
    input: { id: "glSalesPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "gl-sales-pct", amount: -x, hold: "cost" };
    },
  },
  {
    id: "gl-gm-down",
    title: "Gross margin X points lower",
    blurb: "Product sales stay. Cost of sales moves so GL gross margin falls.",
    input: { id: "glGmDownPts", label: "Points", suffix: "pts", min: 1, max: 80, defaultValue: 3 },
    scenario: function (x) {
      return { kind: "gl-gm-points", amount: -x, hold: "cost" };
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

export const AR_OPEN_PROMPTS: DashPrompt[] = [
  {
    id: "ar-collect",
    title: "Collect X% of outstanding receivables",
    blurb: "Open AR balance, overdue $, and potential discount scale down. Invoice counts stay.",
    input: { id: "arCollectPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "ar-collect-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "ar-overdue",
    title: "Collect X% of overdue invoices",
    blurb: "Overdue dollars and the overdue customer list shrink. Remaining AR is current work.",
    input: { id: "arOverduePct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "ar-overdue-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "ar-top",
    title: "Top X overdue customers pay in full",
    blurb: "The largest overdue accounts clear. Open AR and overdue % move with those balances.",
    input: { id: "arTopN", label: "Customers", suffix: "", min: 1, max: 12, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "ar-top-overdue", amount: x, hold: "cost" };
    },
  },
  {
    id: "ar-largest",
    title: "Largest overdue customer pays X%",
    blurb: "Only the top overdue account is restated. Other customers stay as booked.",
    input: { id: "arLargestPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 50 },
    scenario: function (x) {
      return { kind: "ar-largest-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "ar-share",
    title: "Overdue share of AR down to X%",
    blurb: "Collect enough overdue dollars so overdue / remaining AR hits the target.",
    input: { id: "arOverdueShare", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 30 },
    scenario: function (x) {
      return { kind: "ar-overdue-share", amount: x, hold: "cost" };
    },
  },
];

export const AR_PAID_PROMPTS: DashPrompt[] = [
  {
    id: "ar-ontime",
    title: "On-time payment rate to X%",
    blurb: "AR Paid on-time % moves to the target. Paid dollars stay.",
    input: { id: "arOntimePct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 50 },
    scenario: function (x) {
      return { kind: "ar-ontime-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "ar-dso",
    title: "DSO down X days",
    blurb: "Average days invoice-to-payment on AR Paid drops. This is not the GL cash-cycle DSO.",
    input: { id: "arDaysFaster", label: "Days", suffix: "days", min: 1, max: 90, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "ar-days-faster", amount: x, hold: "cost" };
    },
  },
];

export const AP_OPEN_PROMPTS: DashPrompt[] = [
  {
    id: "ap-pay",
    title: "Pay X% of outstanding AP",
    blurb: "Open AP, overdue $, aging, and remaining discount potential scale down. 100% is pay today.",
    input: { id: "apPayPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "ap-pay-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "ap-overdue",
    title: "Pay X% of overdue AP",
    blurb: "Overdue vendor invoices clear. Remaining AP is still open. 100% is pay overdue immediately.",
    input: { id: "apOverduePayPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 100 },
    scenario: function (x) {
      return { kind: "ap-overdue-pay", amount: x, hold: "cost" };
    },
  },
  {
    id: "ap-capture",
    title: "Capture X% of available discounts",
    blurb: "Potential discount $ becomes the captured share. Open AP dollars stay until you pay them.",
    input: { id: "apDiscountCapture", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 50 },
    scenario: function (x) {
      return { kind: "ap-discount-capture", amount: x, hold: "cost" };
    },
  },
  {
    id: "ap-discount-cut",
    title: "Available discounts down X%",
    blurb: "Vendors shrink early-pay offers. Remaining potential discount $ scales down.",
    input: { id: "apDiscountPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 50 },
    scenario: function (x) {
      return { kind: "ap-discount-pct", amount: x, hold: "cost" };
    },
  },
];

export const AP_PAID_PROMPTS: DashPrompt[] = [
  {
    id: "ap-dpo-up",
    title: "Days to pay +X days",
    blurb: "Average days to pay on AP Payments lengthens. Paid dollars stay.",
    input: { id: "apDpoDays", label: "Days", suffix: "days", min: 1, max: 90, defaultValue: 15 },
    scenario: function (x) {
      return { kind: "ap-dpo-days", amount: x, hold: "cost" };
    },
  },
  {
    id: "ap-dpo-set",
    title: "Days to pay set to X",
    blurb: "Average days to pay moves to the target. This is not GL supplier terms.",
    input: { id: "apDpoTarget", label: "Days", suffix: "days", min: 1, max: 180, defaultValue: 60 },
    scenario: function (x) {
      return { kind: "ap-dpo-target", amount: x, hold: "cost" };
    },
  },
];

export const GL_SECTIONS: PromptSection[] = [
  {
    heading: "Profitability & expenses",
    blurb: "Rebuilds the P&L. Prior year and budget stay as booked. Slide the amount where the prompt needs X.",
    prompts: GL_PROFIT_PROMPTS,
    dest: "/what-if/gl/statements/pl",
    action: "Rebuild P&L",
  },
  {
    heading: "Working capital",
    blurb: "Rebuilds Financial Ratios. AR and inventory moves also restate cash on the balance sheet.",
    prompts: GL_WORKING_CAPITAL_PROMPTS,
    dest: "/what-if/gl/ratios",
    action: "Rebuild ratios",
  },
  {
    heading: "Balance sheet",
    blurb: "Rebuilds the Balance Sheet and Cash Flow. Hypothetical cash, debt, and equipment stay separate from reported actuals.",
    prompts: GL_BALANCE_SHEET_PROMPTS,
    dest: "/what-if/gl/statements/bs",
    action: "Rebuild balance sheet",
  },
  {
    heading: "Planning",
    blurb: "Applies the change to the current GL book. Dates do not forecast forward.",
    prompts: GL_PLANNING_PROMPTS,
    dest: "/what-if/gl/overview",
    action: "Rebuild overview",
  },
];

export const AR_SECTIONS: PromptSection[] = [
  {
    heading: "AR Open",
    blurb: "Rebuilds AR Open Invoices. Slide the amount where the prompt needs X.",
    prompts: AR_OPEN_PROMPTS,
    dest: "/what-if/ar/open",
    action: "Rebuild AR Open",
  },
  {
    heading: "AR Paid",
    blurb: "Rebuilds AR Paid Invoices. On-time % and days-to-pay are the paid book, not GL DSO.",
    prompts: AR_PAID_PROMPTS,
    dest: "/what-if/ar/paid",
    action: "Rebuild AR Paid",
  },
];

export const AP_SECTIONS: PromptSection[] = [
  {
    heading: "AP Open",
    blurb: "Rebuilds AP Open Invoices. Slide the amount where the prompt needs X.",
    prompts: AP_OPEN_PROMPTS,
    dest: "/what-if/ap/open",
    action: "Rebuild AP Open",
  },
  {
    heading: "AP Payments",
    blurb: "Rebuilds AP Payments. Days to pay is the paid book, not GL supplier terms.",
    prompts: AP_PAID_PROMPTS,
    dest: "/what-if/ap/payments",
    action: "Rebuild AP Payments",
  },
];

export const INV_SHORT_PROMPTS: DashPrompt[] = [
  {
    id: "inv-short-top",
    title: "Replenish the top X shortages",
    blurb: "The highest-value short SKUs fill. Remaining shorts stay.",
    input: { id: "invShortTop", label: "SKUs", suffix: "", min: 1, max: 50, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "inv-short-top", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-short-pct",
    title: "Cut shortage dollars X%",
    blurb: "Every short SKU scales down by that percent. This is not a buy list.",
    input: { id: "invShortPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "inv-short-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-buy-amt",
    title: "Spend $X on the shortage gap",
    blurb: "Dollar-for-dollar against the gap. Not a SKU replenishment plan.",
    input: {
      id: "invBuyAmt",
      label: "Dollars",
      prefix: "$",
      suffix: "",
      min: 0,
      max: 5000000,
      step: 100000,
      defaultValue: 500000,
    },
    scenario: function (x) {
      return { kind: "inv-buy-amt", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-receive-po",
    title: "Receive outstanding POs today",
    blurb: "On PO and inbound fill shorts. Open POs are not a purchasing what-if.",
    scenario: function () {
      return { kind: "inv-receive-po", amount: 1, hold: "cost" };
    },
  },
];

export const INV_VALUE_PROMPTS: DashPrompt[] = [
  {
    id: "inv-value-pct",
    title: "Reduce inventory value X%",
    blurb: "Stock dollars and on-hand qty scale down. GMROI and turns move with the new stock.",
    input: { id: "invValuePct", label: "Percent", suffix: "%", min: 1, max: 50, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "inv-value-pct", amount: x, hold: "cost" };
    },
  },
];

export const INV_GMROI_PROMPTS: DashPrompt[] = [
  {
    id: "inv-gmroi-target",
    title: "Raise GMROI to X by cutting stock",
    blurb: "12-week GP stays. Stock falls until GMROI hits the target.",
    input: { id: "invGmroiTarget", label: "GMROI", suffix: "", min: 0.5, max: 8, step: 0.1, defaultValue: 2.5 },
    scenario: function (x) {
      return { kind: "inv-gmroi-target", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-gm-points",
    title: "Gross margin +X points, stock stays",
    blurb: "GMROI moves with the new margin. On-hand value does not.",
    input: { id: "invGmPts", label: "Points", suffix: "pts", min: 1, max: 20, defaultValue: 3 },
    scenario: function (x) {
      return { kind: "inv-gm-points", amount: x, hold: "cost" };
    },
  },
];

export const INV_DEMAND_PROMPTS: DashPrompt[] = [
  {
    id: "inv-demand-pct",
    title: "12-week demand X% higher",
    blurb: "Shipped demand and shortage need scale up. Stock stays.",
    input: { id: "invDemandPct", label: "Percent", suffix: "%", min: 1, max: 50, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "inv-demand-pct", amount: x, hold: "cost" };
    },
  },
];

export const OPERATIONS_EXAMPLES = [
  "What if we increased our fill rate to 75%?",
  "What if we reduced backorders by 25%?",
  "What if we cleared all backorders older than 180 days?",
  "What if our top 20 backordered products were fully replenished?",
  "What if every writer processed 10% more orders?",
  "What if shipping delays over three days were reduced by 50%?",
  "What if we eliminated all warehouse exception SKUs?",
  "What if we maximized fulfillment using inventory already on hand?",
];

export const OPS_FILL_PROMPTS: DashPrompt[] = [
  {
    id: "ops-fill-target",
    title: "Fill rate to X%",
    blurb: "Invoiced qty shipped ÷ qty ordered. Open-order aging does not move.",
    input: { id: "opsFillTarget", label: "Fill rate", suffix: "%", min: 50, max: 100, defaultValue: 75 },
    scenario: function (x) {
      return { kind: "ops-fill-target", amount: x, hold: "cost" };
    },
  },
];

export const OPS_BACKORDER_PROMPTS: DashPrompt[] = [
  {
    id: "ops-bo-pct",
    title: "Reduce backorders X%",
    blurb: "Operations backorder qty and dollars scale down. Not a cancel on the live SO book.",
    input: { id: "opsBoPct", label: "Percent", suffix: "%", min: 1, max: 80, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "ops-bo-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "ops-bo-older",
    title: "Clear backorders older than X days",
    blurb: "Lines older than X days leave the Operations backorder book.",
    input: { id: "opsBoOlder", label: "Days", suffix: "days", min: 30, max: 365, step: 30, defaultValue: 180 },
    scenario: function (x) {
      return { kind: "ops-bo-older", amount: x, hold: "cost" };
    },
  },
  {
    id: "ops-bo-top",
    title: "Replenish the top X backordered products",
    blurb: "The largest backordered products go to zero. Remaining products stay.",
    input: { id: "opsBoTop", label: "Products", suffix: "", min: 1, max: 50, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "ops-bo-top", amount: x, hold: "cost" };
    },
  },
];

export const OPS_WRITER_PROMPTS: DashPrompt[] = [
  {
    id: "ops-writer-pct",
    title: "Every writer processes X% more orders",
    blurb: "Orders and lines scale up. Not a staffing-hours or overtime model.",
    input: { id: "opsWriterPct", label: "Percent", suffix: "%", min: 1, max: 50, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "ops-writer-pct", amount: x, hold: "cost" };
    },
  },
];

export const OPS_CYCLE_PROMPTS: DashPrompt[] = [
  {
    id: "ops-cycle-delay",
    title: "Shipping delays over 3 days down X%",
    blurb: "Invoice-to-ship only. The open-order backlog does not move.",
    input: { id: "opsCycleDelay", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 50 },
    scenario: function (x) {
      return { kind: "ops-cycle-delay", amount: x, hold: "cost" };
    },
  },
];

export const OPS_WAREHOUSE_PROMPTS: DashPrompt[] = [
  {
    id: "ops-whse-ex",
    title: "Eliminate warehouse exception SKUs",
    blurb: "Exception count goes to zero. The inventory snapshot does not rewrite.",
    scenario: function () {
      return { kind: "ops-whse-ex", amount: 1, hold: "cost" };
    },
  },
  {
    id: "ops-fill-stock",
    title: "Maximize fulfillment from on-hand stock",
    blurb: "Available inventory covers outstanding backorders first. Remaining shorts stay.",
    scenario: function () {
      return { kind: "ops-fill-stock", amount: 1, hold: "cost" };
    },
  },
];

export const OPERATIONS_SECTIONS: PromptSection[] = [
  {
    heading: "Fill & Rates",
    blurb: "Rebuilds Operations Overview. Fill is invoiced grain, not open-order fill.",
    prompts: OPS_FILL_PROMPTS,
    dest: "/what-if/operations/overview",
    action: "Rebuild fill rate",
  },
  {
    heading: "Backorders",
    blurb: "Rebuilds Operations Backorders. Distinct from Open Orders cancel-backorder.",
    prompts: OPS_BACKORDER_PROMPTS,
    dest: "/what-if/operations/backorders",
    action: "Rebuild backorders",
  },
  {
    heading: "Writers",
    blurb: "Rebuilds Writer Productivity. Orders and lines only — no hours or capacity.",
    prompts: OPS_WRITER_PROMPTS,
    dest: "/what-if/operations/writers",
    action: "Rebuild writers",
  },
  {
    heading: "Cycle Times",
    blurb: "Rebuilds invoice-to-ship. Order-to-fulfillment stays on Open Orders.",
    prompts: OPS_CYCLE_PROMPTS,
    dest: "/what-if/operations/cycle-times",
    action: "Rebuild cycle times",
  },
  {
    heading: "Warehouse",
    blurb: "Rebuilds Warehouse Readiness. Frozen inventory screens stay as captured.",
    prompts: OPS_WAREHOUSE_PROMPTS,
    dest: "/what-if/operations/warehouse",
    action: "Rebuild warehouse",
  },
];

export const INVENTORY_SECTIONS: PromptSection[] = [
  {
    heading: "Replenishment",
    blurb: "Rebuilds Inventory Shorts. Slide the amount where the prompt needs X.",
    prompts: INV_SHORT_PROMPTS,
    dest: "/what-if/inventory/shorts",
    action: "Rebuild shorts",
  },
  {
    heading: "Value",
    blurb: "Rebuilds Inventory Value. Frozen MoM does not change.",
    prompts: INV_VALUE_PROMPTS,
    dest: "/what-if/inventory/value",
    action: "Rebuild value",
  },
  {
    heading: "GMROI",
    blurb: "Rebuilds GMROI / Turns. GMROI and turns are derived from stock and 12-week GP.",
    prompts: INV_GMROI_PROMPTS,
    dest: "/what-if/inventory/gmroi",
    action: "Rebuild GMROI",
  },
  {
    heading: "Demand",
    blurb: "Rebuilds Overview demand and the cover gap on Shorts.",
    prompts: INV_DEMAND_PROMPTS,
    dest: "/what-if/inventory/overview",
    action: "Rebuild overview",
  },
];

export const PURCHASING_EXAMPLES = [
  "What if we reduced open purchase orders by 20%?",
  "What if our largest supplier delayed deliveries by 14 days?",
  "What if we received 50% of our outstanding purchase order quantities?",
  "What if we negotiated 5% lower prices from our top five vendors?",
  "What if we eliminated all purchase orders older than 180 days that are no longer needed?",
  "What if we reduced purchasing commitments by $500,000?",
  "What if we increased monthly purchasing activity by 20%?",
  "What if we eliminated all purchase orders without promised delivery dates?",
];

export const PO_OPEN_PROMPTS: DashPrompt[] = [
  {
    id: "po-open-pct",
    title: "Reduce open POs X%",
    blurb: "Open PO dollars scale down. Inventory on-hand does not change.",
    input: { id: "poOpenPct", label: "Percent", suffix: "%", min: 1, max: 80, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "po-open-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "po-commit-amt",
    title: "Reduce commitments $X",
    blurb: "Dollar-for-dollar off the largest open POs.",
    input: {
      id: "poCommitAmt",
      label: "Dollars",
      prefix: "$",
      suffix: "",
      min: 0,
      max: 5000000,
      step: 50000,
      defaultValue: 500000,
    },
    scenario: function (x) {
      return { kind: "po-commit-amt", amount: x, hold: "cost" };
    },
  },
  {
    id: "po-older",
    title: "Close POs older than X days",
    blurb: "Aged open POs leave the purchasing book. Not a live ERP close.",
    input: { id: "poOlder", label: "Days", suffix: "days", min: 30, max: 365, step: 30, defaultValue: 180 },
    scenario: function (x) {
      return { kind: "po-older", amount: x, hold: "cost" };
    },
  },
];

export const PO_VENDOR_PROMPTS: DashPrompt[] = [
  {
    id: "po-top-price",
    title: "Top 5 vendors X% lower prices",
    blurb: "Open $ and ordered $ for the five largest vendors scale down.",
    input: { id: "poTopPrice", label: "Percent", suffix: "%", min: 1, max: 25, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "po-top-price", amount: x, hold: "cost" };
    },
  },
];

export const PO_DELAY_PROMPTS: DashPrompt[] = [
  {
    id: "po-delay-days",
    title: "Largest supplier delayed X days",
    blurb: "Open POs from the largest vendor age out. Sales-order delays stay on Open Orders.",
    input: { id: "poDelayDays", label: "Days", suffix: "days", min: 1, max: 60, defaultValue: 14 },
    scenario: function (x) {
      return { kind: "po-delay-days", amount: x, hold: "cost" };
    },
  },
  {
    id: "po-no-promise",
    title: "Eliminate POs with no promise date",
    blurb: "Aged undated POs leave Late Inbound. Dated past-promise rows stay.",
    scenario: function () {
      return { kind: "po-no-promise", amount: 1, hold: "cost" };
    },
  },
];

export const PO_FLOW_PROMPTS: DashPrompt[] = [
  {
    id: "po-receive-pct",
    title: "Receive X% of outstanding PO qty",
    blurb: "Open PO $ falls and received YTD rises. Not the Inventory receive-all prompt.",
    input: { id: "poReceivePct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 50 },
    scenario: function (x) {
      return { kind: "po-receive-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "po-activity-pct",
    title: "Monthly purchasing activity X% higher",
    blurb: "Ordered YTD and the monthly ordered series scale. Open PO $ stays unless you pick a commitments prompt.",
    input: { id: "poActivityPct", label: "Percent", suffix: "%", min: 1, max: 50, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "po-activity-pct", amount: x, hold: "cost" };
    },
  },
];

export const PURCHASING_SECTIONS: PromptSection[] = [
  {
    heading: "Open POs",
    blurb: "Rebuilds Purchasing Overview and Open POs.",
    prompts: PO_OPEN_PROMPTS,
    dest: "/what-if/purchasing/open-pos",
    action: "Rebuild open POs",
  },
  {
    heading: "Vendors",
    blurb: "Rebuilds Vendors. Top five by open $.",
    prompts: PO_VENDOR_PROMPTS,
    dest: "/what-if/purchasing/vendors",
    action: "Rebuild vendors",
  },
  {
    heading: "Late inbound",
    blurb: "Rebuilds Late Inbound. Distinct from Open Orders supplier delay.",
    prompts: PO_DELAY_PROMPTS,
    dest: "/what-if/purchasing/late-inbound",
    action: "Rebuild late inbound",
  },
  {
    heading: "Receipts & activity",
    blurb: "Rebuilds Overview receipts and monthly ordered. Inventory shorts stay on Inventory.",
    prompts: PO_FLOW_PROMPTS,
    dest: "/what-if/purchasing/overview",
    action: "Rebuild overview",
  },
];

export function destForScenario(scenario: WhatIfScenario) {
  if (isPoWhatIfKind(scenario.kind)) return destForPurchasingQuestion(scenario) || "/what-if/purchasing/overview";
  if (isOpsWhatIfKind(scenario.kind)) return destForOperationsQuestion(scenario) || "/what-if/operations/overview";
  if (isInvWhatIfKind(scenario.kind)) return destForInventoryQuestion(scenario) || "/what-if/inventory/overview";
  if (isArWhatIfKind(scenario.kind)) return destForArQuestion(scenario) || "/what-if/ar/open";
  if (isApWhatIfKind(scenario.kind)) return destForApQuestion(scenario) || "/what-if/ap/open";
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
    isGlWhatIfKind(scenario.kind) ||
    isArWhatIfKind(scenario.kind) ||
    isApWhatIfKind(scenario.kind) ||
    isInvWhatIfKind(scenario.kind) ||
    isOpsWhatIfKind(scenario.kind) ||
    isPoWhatIfKind(scenario.kind)
  ) {
    return null;
  }
  return "/what-if/invoice/overview";
}

export function destForPurchasingQuestion(scenario: WhatIfScenario) {
  if (scenario.kind === "po-open-pct" || scenario.kind === "po-older" || scenario.kind === "po-commit-amt") {
    return "/what-if/purchasing/open-pos";
  }
  if (scenario.kind === "po-top-price") return "/what-if/purchasing/vendors";
  if (scenario.kind === "po-delay-days" || scenario.kind === "po-no-promise") return "/what-if/purchasing/late-inbound";
  if (isPoWhatIfKind(scenario.kind)) return "/what-if/purchasing/overview";
  return null;
}

export function destForOperationsQuestion(scenario: WhatIfScenario) {
  if (scenario.kind === "ops-fill-target") return "/what-if/operations/overview";
  if (scenario.kind === "ops-bo-pct" || scenario.kind === "ops-bo-older" || scenario.kind === "ops-bo-top") {
    return "/what-if/operations/backorders";
  }
  if (scenario.kind === "ops-writer-pct") return "/what-if/operations/writers";
  if (scenario.kind === "ops-cycle-delay") return "/what-if/operations/cycle-times";
  if (scenario.kind === "ops-whse-ex" || scenario.kind === "ops-fill-stock") return "/what-if/operations/warehouse";
  if (isOpsWhatIfKind(scenario.kind)) return "/what-if/operations/overview";
  return null;
}

export function destForInventoryQuestion(scenario: WhatIfScenario) {
  if (
    scenario.kind === "inv-short-top" ||
    scenario.kind === "inv-short-pct" ||
    scenario.kind === "inv-buy-amt" ||
    scenario.kind === "inv-receive-po"
  ) {
    return "/what-if/inventory/shorts";
  }
  if (scenario.kind === "inv-value-pct") return "/what-if/inventory/value";
  if (scenario.kind === "inv-gmroi-target" || scenario.kind === "inv-gm-points") return "/what-if/inventory/gmroi";
  if (isInvWhatIfKind(scenario.kind)) return "/what-if/inventory/overview";
  return null;
}

export function destForArQuestion(scenario: WhatIfScenario) {
  if (scenario.kind === "ar-ontime-pct" || scenario.kind === "ar-days-faster") return "/what-if/ar/paid";
  if (isArWhatIfKind(scenario.kind)) return "/what-if/ar/open";
  return null;
}

export function destForApQuestion(scenario: WhatIfScenario) {
  if (scenario.kind === "ap-dpo-days" || scenario.kind === "ap-dpo-target") return "/what-if/ap/payments";
  if (isApWhatIfKind(scenario.kind)) return "/what-if/ap/open";
  return null;
}

export function destForReturnsQuestion(scenario: WhatIfScenario) {
  if (isReturnsWhatIfKind(scenario.kind)) return "/what-if/returns/overview";
  return null;
}

export function destForGlQuestion(scenario: WhatIfScenario) {
  if (
    isArWhatIfKind(scenario.kind) ||
    isApWhatIfKind(scenario.kind) ||
    isInvWhatIfKind(scenario.kind) ||
    isOpsWhatIfKind(scenario.kind) ||
    isPoWhatIfKind(scenario.kind)
  ) {
    return null;
  }
  if (
    scenario.kind === "gl-opex-pct" ||
    scenario.kind === "gl-gm-points" ||
    scenario.kind === "gl-top-opex" ||
    scenario.kind === "gl-payroll-pct" ||
    scenario.kind === "gl-cogs-pct" ||
    scenario.kind === "gl-rev-gm" ||
    scenario.kind === "gl-op-profit-amt"
  ) {
    return "/what-if/gl/statements/pl";
  }
  if (
    scenario.kind === "gl-dso-days" ||
    scenario.kind === "gl-ar-amt" ||
    scenario.kind === "gl-inv-pct" ||
    scenario.kind === "gl-dpo-days"
  ) {
    return "/what-if/gl/ratios";
  }
  if (scenario.kind === "gl-debt-amt" || scenario.kind === "gl-capex-amt") {
    return "/what-if/gl/statements/bs";
  }
  if (isGlWhatIfKind(scenario.kind)) return "/what-if/gl/overview";
  return null;
}

export function destForOpenOrderQuestion(scenario: WhatIfScenario) {
  if (isQuoteWhatIfKind(scenario.kind)) return "/what-if/open-orders/quotes";
  if (isOpenOrderWhatIfKind(scenario.kind)) return "/what-if/open-orders/orders";
  if (
    isReturnsWhatIfKind(scenario.kind) ||
    isGlWhatIfKind(scenario.kind) ||
    isArWhatIfKind(scenario.kind) ||
    isApWhatIfKind(scenario.kind) ||
    isInvWhatIfKind(scenario.kind) ||
    isOpsWhatIfKind(scenario.kind) ||
    isPoWhatIfKind(scenario.kind)
  ) {
    return null;
  }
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
    pathname === "/what-if/gl" ||
    pathname === "/what-if/ar" ||
    pathname === "/what-if/ap" ||
    pathname === "/what-if/inventory" ||
    pathname === "/what-if/operations" ||
    pathname === "/what-if/purchasing"
  );
}
