import { isAskCrmPipelineQuestion } from "./ask/crmPipelineIntent";
import { isAskSalesBookQuestion, isAskTopCustomersQuestion } from "./ask/period";
import {
  ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION,
  ASK_YTD_SALES_AND_INVENTORY_QUESTION,
  toolsForRequestedAskMetrics,
} from "./ask/metrics";

export type AskEvalCase = {
  id: string;
  question: string;
  domain: string;
  expectedTools: string[];
  chip: string;
};

export const GL_ASK_CHIP_ID = "gl-ratio";
export const GL_ASK_CHIP = "GL product sales YTD / quick ratio";

/** Hide the GL starter when the session has no GL access (same flag as nav). */
export function askStarterCases(opts?: { hasGlAccess?: boolean | null }): AskEvalCase[] {
  const allowGl = !opts || opts.hasGlAccess !== false;
  if (allowGl) return ASK_EVAL_CASES.slice();
  return ASK_EVAL_CASES.filter(function (row) {
    return row.id !== GL_ASK_CHIP_ID;
  });
}

export const ASK_EVAL_CASES: AskEvalCase[] = [
  {
    id: "brief-health",
    question: "How healthy is the company this morning?",
    domain: "Morning Brief",
    expectedTools: ["get_executive_overview"],
    chip: "Company health",
  },
  {
    id: "invoice-gp",
    question: "What is YTD GP% on invoices?",
    domain: "Invoice",
    expectedTools: ["get_invoice_kpis"],
    chip: "YTD GP%",
  },
  {
    id: "what-if-gp",
    question: "What if my GP was 5 points higher, how would it impact sales?",
    domain: "What If",
    expectedTools: ["run_what_if"],
    chip: "What if GP +5",
  },
  {
    id: "invoice-freight",
    question: "Where is freight eating GP this month?",
    domain: "Invoice",
    expectedTools: ["get_invoice_freight"],
    chip: "Freight eaters",
  },
  {
    id: "invoice-margin-leak",
    question: "Where is margin leaking this month?",
    domain: "Invoice",
    expectedTools: ["get_invoice_margin_leak"],
    chip: "Margin leak",
  },
  {
    id: "why-down",
    question: "Why is this down?",
    domain: "Invoice",
    expectedTools: ["get_kpi_why_down"],
    chip: "Why is this down?",
  },
  {
    id: "returns-customers",
    question: "Which customers have the most return dollars?",
    domain: "Returns",
    expectedTools: ["get_returns_overview"],
    chip: "Top return customers",
  },
  {
    id: "purchasing-open-late",
    question: "How much is open on POs and which inbound is late?",
    domain: "Purchasing",
    expectedTools: ["get_purchasing_overview", "get_purchasing_late_inbound"],
    chip: "Open PO $ / late inbound",
  },
  {
    id: "inventory-shorts",
    question: "What is inventory value and which SKUs are short?",
    domain: "Inventory",
    expectedTools: ["get_inventory_overview", "get_inventory_shorts"],
    chip: "Inventory value / shorts",
  },
  {
    id: "inventory-gmroi",
    question: "What is inventory GMROI and how fast is stock turning?",
    domain: "Inventory",
    expectedTools: ["get_inventory_gmroi"],
    chip: "Inventory GMROI / turns",
  },
  {
    id: "ops-fill-bo",
    question: "What is fill rate and the backorder picture?",
    domain: "Operations",
    expectedTools: ["get_operations_overview", "get_ops_backorders"],
    chip: "Fill rate / backorders",
  },
  {
    id: "ar-ap-overdue",
    question: "How much AR is overdue versus AP overdue?",
    domain: "AR/AP",
    expectedTools: ["get_ar_ap_summary"],
    chip: "AR vs AP overdue",
  },
  {
    id: "ytd-sales-ar-overdue",
    question: ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION,
    domain: "Invoice / AR",
    expectedTools: ["get_sales", "get_ar_ap_summary"],
    chip: "YTD sales / AR overdue %",
  },
  {
    id: "ytd-sales-inventory",
    question: ASK_YTD_SALES_AND_INVENTORY_QUESTION,
    domain: "Invoice / Inventory",
    expectedTools: ["get_sales", "get_inventory_overview"],
    chip: "YTD sales / inventory value",
  },
  {
    id: "gl-ratio",
    question: "What is GL product sales YTD and the quick ratio?",
    domain: "GL",
    expectedTools: ["get_gl_overview", "get_gl_ratios"],
    chip: GL_ASK_CHIP,
  },
  {
    id: "orders-quotes",
    question: "How much is in open orders and expiring quotes?",
    domain: "Open Orders",
    expectedTools: ["get_open_orders_summary"],
    chip: "Open orders / quotes",
  },
  {
    id: "sales-grade",
    question: "What is the sales scorecard grade?",
    domain: "Scorecards",
    expectedTools: ["get_sales_scorecard"],
    chip: "Sales scorecard grade",
  },
  {
    id: "salesperson-score",
    question: "What is the salesperson scorecard rank vs other reps?",
    domain: "Scorecards",
    expectedTools: ["get_salesperson_scorecard"],
    chip: "Salesperson scorecard",
  },
  {
    id: "customer-360",
    question: "How healthy is this customer and what should I do next?",
    domain: "Customer 360",
    expectedTools: ["get_customer_360"],
    chip: "Customer 360 health",
  },
  {
    id: "vendor-360",
    question: "How healthy is this vendor and what should I do next?",
    domain: "Vendor 360",
    expectedTools: ["get_vendor_360"],
    chip: "Vendor 360 health",
  },
  {
    id: "salesman-360",
    question: "How healthy is this salesman and what should I do next?",
    domain: "Salesman 360",
    expectedTools: ["get_salesman_360"],
    chip: "Salesman 360 health",
  },
  {
    id: "product-line-360",
    question: "How healthy is this product line and what should I do next?",
    domain: "Product Line 360",
    expectedTools: ["get_product_line_360"],
    chip: "Product Line 360 health",
  },
  {
    id: "product-360",
    question: "How healthy is this product and what should I do next?",
    domain: "Product 360",
    expectedTools: ["get_product_360"],
    chip: "Product 360 health",
  },
  {
    id: "predict-stockout",
    question: "Which SKUs are forecast to stock out, and what else is a prediction this morning?",
    domain: "Predict",
    expectedTools: ["get_predictions"],
    chip: "Stockout forecasts",
  },
];

function addTool(hits: string[], name: string) {
  if (hits.indexOf(name) < 0) hits.push(name);
}

/** Keyword router used as a last-resort tool fallback and for the eval pack. */
export function suggestAskTools(question: string): string[] {
  const q = String(question || "").toLowerCase();
  const hits: string[] = [];

  if (
    /\bwhat[ -]?if\b/.test(q) ||
    /clear orders older than|cancel .+ of backorders|ship all shippable|lose (?:the )?largest customer|prioritize highest-?margin|increase warehouse capacity|simulat(?:e|ing) supplier delays/.test(
      q
    )
  ) {
    addTool(hits, "run_what_if");
    return hits;
  }

  if (
    /\bwhy is this down\b|\bwhy is it down\b|\bwhy is this (?:kpi |metric |number |score |grade )?down\b|\bwhy (?:is|are) .{0,80}\bdown\b|\bwhy is the sales grade slipping\b|\bwhy did .{0,60}(?:slip|drop|fall)\b/i.test(
      question
    )
  ) {
    addTool(hits, "get_kpi_why_down");
    return hits;
  }

  if (/return/.test(q)) addTool(hits, "get_returns_overview");

  if (/open po|purchase|purchasing|overdue inbound|late inbound|\bpo[s]?\b/.test(q)) {
    addTool(hits, "get_purchasing_overview");
    if (/late|overdue inbound|inbound/.test(q)) addTool(hits, "get_purchasing_late_inbound");
  }

  if (/short|at[- ]risk sku|stockout|lacking/.test(q)) addTool(hits, "get_inventory_shorts");
  if (/inventory.*(gmroi|turn)|gmroi.*inventory|stock turn|inventory turn/.test(q)) {
    addTool(hits, "get_inventory_gmroi");
  }
  if (/inventory|on[- ]hand|stock value/.test(q)) addTool(hits, "get_inventory_overview");

  if (/fill rate|backorder|operations|cycle time/.test(q)) {
    addTool(hits, "get_operations_overview");
    if (/backorder/.test(q)) addTool(hits, "get_ops_backorders");
  }

  if (/\bar\b|\bap\b|receivable|payable/.test(q) && !/open po|inbound|purchase/.test(q)) {
    addTool(hits, "get_ar_ap_summary");
  }

  if (/quick ratio|gmroi|\bdio\b|\bdso\b|\bdpo\b|cash conversion|working capital/.test(q)) {
    addTool(hits, "get_gl_ratios");
  }
  if (/cash flow|operating cash/.test(q)) addTool(hits, "get_gl_cash_flow");
  if (/\bgl\b|net sales|product sales|income statement|balance sheet/.test(q)) addTool(hits, "get_gl_overview");

  if (/open order|expir.*quote|\bquotes?\b/.test(q)) addTool(hits, "get_open_orders_summary");

  if (isAskCrmPipelineQuestion(question)) {
    addTool(hits, "get_crm_open_opps_dash");
    if (/follow-?up/.test(q)) addTool(hits, "get_crm_coaching");
    return hits;
  }

  if (
    /days[- ]past[- ]due|aging bucket|open ar aging|collection letter|collections (aging|task|kpi|follow-?up|calendar|collector)|promise[- ]to[- ]pay|\bptp\b|overdue follow-?up|exceed.*promise|over-promise|who('s| is) past due|broke (ptp|promise)|chase today|letter status|calendar follow|collector ownership|recovery by collector/.test(
      q
    )
  ) {
    addTool(hits, "get_collections_kpis");
    if (/task|follow-?up|priority|queue|chase today|calendar/.test(q)) {
      addTool(hits, "get_collections_tasks");
      addTool(hits, "get_collections_calendar");
    }
    if (/aging|bucket|days[- ]past[- ]due|past due/.test(q)) addTool(hits, "get_collections_aging");
    if (/letter status|letters? (sent|assigned|printed|emailed)|collection letter/.test(q)) {
      addTool(hits, "get_collections_letters");
    }
    if (/broke|broken|\bptp\b|promise/.test(q)) addTool(hits, "get_collections_promises");
    if (/exceed|over-?promise/.test(q)) addTool(hits, "get_collections_over_promise");
    if (/letterhead|sender|document settings/.test(q)) addTool(hits, "get_collections_letterhead");
    if (/collector|ownership|recovery/.test(q)) addTool(hits, "get_collections_collectors");
  }

  if (/margin leak|leak finder|leaking (margin|gp)|dollars lost to (freight|discount|cost)/.test(q)) {
    addTool(hits, "get_invoice_margin_leak");
  }
  if (/margin report|margin drop|bottom customer|bottom product/.test(q)) {
    addTool(hits, "get_invoice_margin");
  }
  if (/freight eater|freight cost|under-?recover|freight (eating|gp)|gp (by |from )?freight/.test(q)) {
    addTool(hits, "get_invoice_freight");
  }
  if (isAskTopCustomersQuestion(q)) addTool(hits, "get_top_customers");
  if (/\b(?:vs|versus|against)\s+budget\b|\bsales\s+vs\s+budget\b/.test(q)) {
    addTool(hits, "get_gl_overview");
  }
  const salesBook = isAskSalesBookQuestion(question);
  if (/ytd gp|gp%|gross profit/.test(q) || (/invoice/.test(q) && !salesBook && !/\binvoiced\b/.test(q))) {
    addTool(hits, "get_invoice_kpis");
  }
  if (salesBook) addTool(hits, "get_sales");

  if (/this customer|customer 360|this account/.test(q)) {
    addTool(hits, "get_customer_360");
  }
  if (/this salesman|salesman 360|this rep/.test(q)) {
    addTool(hits, "get_salesman_360");
  }

  if (/this vendor|vendor 360/.test(q)) {
    addTool(hits, "get_vendor_360");
  }
  if (/this product line|product line 360|product-line 360/.test(q)) {
    addTool(hits, "get_product_line_360");
  } else if (/this product|product 360|this sku/.test(q)) {
    addTool(hits, "get_product_360");
  }

  if (/scorecard|grade/.test(q)) {
    addTool(hits, "get_sales_scorecard");
    if (/customer/.test(q)) addTool(hits, "get_customer_scorecard");
    if (/vendor/.test(q)) addTool(hits, "get_vendor_scorecard");
    if (/salesperson|salesman|rep/.test(q)) addTool(hits, "get_salesperson_scorecard");
  }

  if (
    /forecast|prediction|predict mode|stockout|slow-?mover|overstock|buy-?gap|churn|collections risk|supplier reliability/.test(
      q
    )
  ) {
    addTool(hits, "get_predictions");
  }

  if (/morning|brief|company health|exception/.test(q) || (/healthy/.test(q) && hits.length === 0)) {
    addTool(hits, "get_executive_overview");
  }

  if (/\bytd\b/.test(q) && /\bmtd\b/.test(q)) addTool(hits, "get_executive_overview");
  if (/ytd|mtd/.test(q) && hits.length === 0) addTool(hits, "get_executive_overview");
  if (!hits.length) addTool(hits, "get_executive_overview");
  const needed = toolsForRequestedAskMetrics(question);
  for (let i = 0; i < needed.length; i++) addTool(hits, needed[i]);
  return hits.slice(0, Math.max(4, needed.length));
}

export function needsGrounding(question: string) {
  const q = String(question || "").trim().toLowerCase();
  if (!q) return false;
  if (q.length < 48 && /^(hi|hello|hey|thanks|thank you|what can you|who are you|help)\b/.test(q)) {
    return false;
  }
  return true;
}

export type AskEvalLiveInput = {
  toolsCalled: string[];
  sources: { label?: string; href?: string }[];
  nextSteps?: { label?: string; href?: string }[];
  answer: string;
  error?: string;
};

export type AskEvalLiveResult = {
  id: string;
  pass: boolean;
  reasons: string[];
};

export function scoreAskEval(evalCase: AskEvalCase, live: AskEvalLiveInput): AskEvalLiveResult {
  const reasons: string[] = [];
  const tools = live.toolsCalled || [];
  const sources = live.sources || [];
  const steps = live.nextSteps || [];
  const answer = String(live.answer || "").trim();

  if (live.error) reasons.push("request error: " + live.error);
  if (!answer) reasons.push("empty answer");

  let toolHit = false;
  for (let i = 0; i < evalCase.expectedTools.length; i++) {
    if (tools.indexOf(evalCase.expectedTools[i]) >= 0) {
      toolHit = true;
      break;
    }
  }
  if (!toolHit) reasons.push("missing expected tool (called " + (tools.join(", ") || "none") + ")");

  if (!sources.length) reasons.push("no source chips");
  if (needsGrounding(evalCase.question) && !steps.length && !sources.length) {
    reasons.push("no next-step or source links");
  }

  const invented = /\b(approximately|roughly|i estimate|i'd guess|i guess|around \d)/i.test(answer);
  if (invented) reasons.push("answer sounds estimated");

  return {
    id: evalCase.id,
    pass: reasons.length === 0,
    reasons: reasons,
  };
}

export function runOfflineAskEval(registeredTools: string[]) {
  const results: {
    id: string;
    question: string;
    domain: string;
    expectedTools: string[];
    suggested: string[];
    pass: boolean;
    reasons: string[];
  }[] = [];

  for (let i = 0; i < ASK_EVAL_CASES.length; i++) {
    const evalCase = ASK_EVAL_CASES[i];
    const suggested = suggestAskTools(evalCase.question);
    const reasons: string[] = [];
    for (let t = 0; t < evalCase.expectedTools.length; t++) {
      const name = evalCase.expectedTools[t];
      if (registeredTools.indexOf(name) < 0) reasons.push("tool not registered: " + name);
      if (suggested.indexOf(name) < 0) reasons.push("router missed: " + name);
    }
    results.push({
      id: evalCase.id,
      question: evalCase.question,
      domain: evalCase.domain,
      expectedTools: evalCase.expectedTools,
      suggested: suggested,
      pass: reasons.length === 0,
      reasons: reasons,
    });
  }

  let passed = 0;
  for (let i = 0; i < results.length; i++) {
    if (results[i].pass) passed += 1;
  }
  return {
    passed: passed,
    failed: results.length - passed,
    total: results.length,
    results: results,
  };
}
