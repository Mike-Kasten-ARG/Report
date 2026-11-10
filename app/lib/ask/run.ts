import { needsGrounding, suggestAskTools } from "../askEval";
import { selectAskHistory } from "./history";
import {
  type AskContext,
  type AskNextStep,
  type AskSource,
  askToolAcceptsProduct,
  hrefHasProductFilter,
  isAskToolAuthDenied,
  mergeAskNextSteps,
  mergeAskSources,
  openaiAskTools,
  runAskTool,
  scopeAskSkuChipLinks,
} from "../askTools";
import {
  collectionsAskSystemPrompt,
  isCollectionsAskSurface,
  suggestCollectionsAskTools,
} from "../collections/askMike";
import { resolveCrmTenantId } from "../crm/accountsModel";
import {
  ASK_CRM_UNAVAILABLE,
  isAskCrmPipelineQuestion,
  resolveAskCrmActor,
} from "./crmPipelineAnswer";
import { crmAskSystemPrompt, isCrmAskSurface, markAskCrmOpenOppsDash, suggestCrmAskTools } from "../crm/askMike";
import { namedAccountFromPrepMeetingQuestion } from "../crm/meetingBrief";
import { sanitizeAccountPrepContext } from "../crm/accountPrep";
import {
  isWhyDownQuestion,
  overlayWhyDownContextForDisplay,
  sanitizeWhyDownContext,
  type WhyDownContext,
} from "../bi/whyDown";
import {
  overlayAskLinkList,
  overlayAskSalesmanMentions,
  polishAskAnswer,
  sanitizeAskLinkList,
  scopeAskProseDashLinks,
} from "./display";
import { scopedSalesmanFilterValue, type SalesmanScope } from "../auth/salesmanFilter";
import type { SessionTenant } from "../auth/sessionTenant";
import { bindRequestTenantScope } from "../auth/tenantRequestScope";
import type { TenantScope } from "../tenant-scope";
import {
  applyDemoOverlay,
  overlayCustomerName,
  overlayProductLineAlias,
  overlaySalesmanQueryValue,
  overlaySku,
  overlayVendorName,
} from "../demo/overlay";
import { sessionDemoEnabled } from "../demo/session";
import { CUSTOMER_360_HEALTH_PROMPT_RULES } from "../mikes360/customerBrief";
import {
  askDeniedTenantMessage,
  askPeriodLocked,
  deniedAskTenantFromQuestion,
  isAskByBranchQuestion,
  isAskSalesBookQuestion,
  isAskTopCustomersQuestion,
  namedRepFromQuestion,
  resolveAskPeriod,
} from "./period";
import {
  ASK_SALES_BY_BRANCH_UNSUPPORTED,
  applyAskSalesFinalAnswer,
  shapeAskSalesBook,
  type AskSalesBook,
  type AskSalesRow,
} from "./salesAnswer";
import { isAskFillBackorderQuestion } from "./opsAnswer";
import {
  isAskYtdSalesAndArOverdueQuestion,
  pickAskYtdSalesAndArOverdueSources,
  pickAskYtdSalesAndArOverdueSteps,
} from "./salesArAnswer";
import { defaultAskYear } from "../years";

export type { AskChatMsg } from "./history";

export type AskQuestionInput = {
  request: Request;
  companyTag: string | null;
  tenantScope?: TenantScope;
  sessionTenant?: SessionTenant | null;
  question: unknown;
  year?: unknown;
  month?: unknown;
  salesman?: unknown;
  branch?: unknown;
  productLine?: unknown;
  priceGroup?: unknown;
  customer?: unknown;
  vendor?: unknown;
  product?: unknown;
  predict?: unknown;
  history?: unknown;
  allowedTabs?: string[] | null;
  isMaster?: boolean;
  tenantId?: string | null;
  surface?: unknown;
  prepContext?: unknown;
  whyDownContext?: unknown;
  salesmanScope?: SalesmanScope | null;
  hasGlAccess?: boolean;
  briefOwnerUserId?: string | null;
};

export type AskQuestionOk = {
  ok: true;
  answer: string;
  sources: AskSource[];
  nextSteps: AskNextStep[];
  tools: string[];
  chart: null;
};

export type AskQuestionErr = {
  ok: false;
  status: number;
  error: string;
};

export type AskQuestionResult = AskQuestionOk | AskQuestionErr;

export function applyAskSkuLinkGuard(
  answer: string,
  sources: AskSource[],
  nextSteps: AskNextStep[],
  opts?: { product?: string; tools?: string[] }
): { answer: string; sources: AskSource[]; nextSteps: AskNextStep[] } {
  const sku = String((opts && opts.product) || "").trim();
  const tools = (opts && opts.tools) || [];
  let skuTurn = !!(sku && sku.toLowerCase() !== "all") || tools.indexOf("get_product_360") >= 0;
  if (!skuTurn) {
    for (let i = 0; i < sources.length; i++) {
      if (hrefHasProductFilter(String(sources[i] && sources[i].href ? sources[i].href : ""))) {
        skuTurn = true;
        break;
      }
    }
  }
  if (!skuTurn) {
    for (let i = 0; i < nextSteps.length; i++) {
      if (hrefHasProductFilter(String(nextSteps[i] && nextSteps[i].href ? nextSteps[i].href : ""))) {
        skuTurn = true;
        break;
      }
    }
  }
  let outSources = sources;
  let outSteps = nextSteps;
  let outAnswer = answer;
  if (skuTurn) {
    const pool = sources.concat(nextSteps);
    outSources = scopeAskSkuChipLinks(sources, sku, pool);
    outSteps = scopeAskSkuChipLinks(nextSteps, sku, pool).slice(0, 3);
    outAnswer = scopeAskProseDashLinks(answer, outSteps, outSources);
  }
  return {
    answer: outAnswer,
    sources: outSources,
    nextSteps: outSteps,
  };
}

function parseArgs(raw: string) {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}

export { applyAskSalesFinalAnswer } from "./salesAnswer";

export function openaiAskConfig(request: Request) {
  const oidc = request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN || "";
  const directKey = process.env.OPENAI_API_KEY || process.env.OPENAI_KEY || "";
  const gatewayKey = process.env.AI_GATEWAY_API_KEY || "";
  const key = directKey || gatewayKey || oidc;
  const useGateway = !directKey;
  const base = (
    process.env.OPENAI_BASE_URL ||
    (useGateway ? "https://ai-gateway.vercel.sh/v1" : "https://api.openai.com/v1")
  ).replace(/\/$/, "");
  const model =
    process.env.OPENAI_MODEL || (useGateway ? "openai/gpt-4o-mini" : "gpt-4o-mini");
  return { key: key, url: base + "/chat/completions", model: model };
}

function systemPrompt(
  year: string,
  month: string,
  salesman: string,
  branch: string,
  customer: string,
  vendor: string,
  predictMode?: boolean,
  productLine?: string,
  priceGroup?: string,
  product?: string,
  surface?: string,
  demoMode?: boolean,
  periodLine?: string
) {
  if (isCrmAskSurface(surface)) {
    return crmAskSystemPrompt({ account: customer, predict: predictMode });
  }
  if (isCollectionsAskSurface(surface)) {
    return collectionsAskSystemPrompt({ customer: customer });
  }
  const shownSalesman =
    demoMode && salesman && salesman !== "all" ? overlaySalesmanQueryValue(salesman) : salesman;
  const shownProduct = demoMode && product ? overlaySku(product) : product;
  const shownProductLine =
    demoMode && productLine && productLine !== "all" ? overlayProductLineAlias(productLine) : productLine;
  const shownPriceGroup =
    demoMode && priceGroup && priceGroup !== "all" ? overlayProductLineAlias(priceGroup) : priceGroup;
  const shownVendor = demoMode && vendor ? overlayVendorName(vendor) : vendor;
  const shownCustomer =
    demoMode && customer && !/^\d+$/.test(String(customer).trim()) ? overlayCustomerName(customer) : customer;
  const customerLine = shownCustomer
    ? "A customer is already selected: " +
      shownCustomer +
      ". Prefer get_customer_360 / get_customer_scorecard and pass customer=" +
      shownCustomer +
      " unless the user names a different account."
    : "If the user names a customer, pass that customer argument on customer-aware tools.";
  const vendorLine = shownVendor
    ? "A vendor is already selected: " +
      shownVendor +
      ". Prefer get_vendor_360 / get_vendor_scorecard and pass vendor=" +
      shownVendor +
      " unless the user names a different supplier."
    : "If the user names a vendor, pass that vendor argument on vendor-aware tools.";
  const salesmanLine =
    !customer && shownSalesman && shownSalesman !== "all"
      ? demoMode
        ? "A salesman is already selected: " +
          shownSalesman +
          ". Prefer get_salesman_360 / get_sales_scorecard for book-level questions. Leave the salesman tool argument unset so the sidebar filter stays applied. Use this Demo name in visible markdown links."
        : "A salesman is already selected: " +
          shownSalesman +
          ". Prefer get_salesman_360 / get_sales_scorecard for book-level questions and pass salesman=" +
          shownSalesman +
          " unless the user names a different rep."
      : "If the user names a salesman or asks about a rep's book, prefer get_salesman_360.";
  const productAskLine = shownProduct
    ? "A product/SKU is already selected: " +
      shownProduct +
      ". Prefer get_product_360 and pass product=" +
      shownProduct +
      " unless the user names a different SKU."
    : "If the user names a product or SKU, prefer get_product_360.";
  const productLineLine =
    shownProductLine && shownProductLine !== "all"
      ? "A product line is already selected: " +
        shownProductLine +
        ". Prefer get_product_line_360 for line-level sales, inventory, and margin questions and pass productLine=" +
        shownProductLine +
        " unless the user names a different line."
      : "If the user names a product line or asks about a line's sales, inventory, GMROI, or margin, prefer get_product_line_360.";
  return `You are Mike, the Ask Mike BI analyst for the signed-in tenant.

Rules:
- Every number must come from a tool result. Never invent, estimate, re-add, round, or reuse figures from chat history unless a tool just returned them. Copy currency strings verbatim.
- Cite the metric name and the window from the tool JSON (today, yesterday, MTD, QTD, YTD, last month, or the startDate/endDate pair). Do not pass year/month to override a resolved period.
- Name the source dash in plain language (example: "from Purchasing overview"). The UI also shows source chips.
- When useful, include 1-3 next steps that match tool "nextSteps" / "sources" links (same dashboards the Overview pages drill into).
- If a tool returns error or empty data, say you do not have that data and name the right dash. Do not fill gaps with guesses.
- If no tool covers the question (payroll, HR, return reasons, columns the dashboards do not have), say so plainly and suggest the closest dash.
- Forecasts come only from get_predictions. Label every forward-looking statement as a prediction or forecast — never as a hard fact. If a type was skipped (including multi-location with no warehouse data), say so.
- What-if questions must call run_what_if. Quote data.sentence. The links open the invoice dashboards rebuilt with that what-if.
- Cross-domain questions should call more than one tool.
- When the question asks for more than one metric, answer each requested figure explicitly and name the source dash next to the figure it supports. Do not drop a requested number because another tool also returned a table.
- “Why is this down?” / sales grade slipping: call get_kpi_why_down. Quote its summary and ranked customers / lines / invoices / salesmen. If metric is scorecard or sales_grade, explain the pts / grade move — never say house sales are up when the chip is a pts drop. Quote the pts delta, not the current score, as the amount it dropped. If sparse, say so and point at Invoice Variance or Sales Scorecard. Use only in-app paths from tool nextSteps/sources (/executive-scorecards/sales, /invoice-dash/variance, /executive-overview). Never example.com, your-dashboard-url, or other placeholder hosts. Never invent names or amounts.${
    demoMode
      ? " Demo Mode: in-app markdown links must use Demo salesman names from the tool JSON (or omit salesman=). Never write warehouse Inform salesman codes into query strings or link labels."
      : ""
  }
- Keep answers short. Do not mention sync gaps or extract freshness.
- Customer 360 health: ${CUSTOMER_360_HEALTH_PROMPT_RULES} Quote brief.headline / risks.why. Do not infer Healthy from an empty risk list.

Sidebar filters already applied unless you override them with tool arguments: year=${year || "all"}, month=${month || "all"}, salesman=${shownSalesman || "all"}, branch=${branch || "all"}, productLine=${shownProductLine || "all"}, priceGroup=${shownPriceGroup || "all"}.
${periodLine || ""}
${customerLine}
${vendorLine}
${salesmanLine}
${productAskLine}
${productLineLine}${
    predictMode
      ? "\nYou are in Predict mode. Call get_predictions. Lead with labeled forecasts (confidence, drivers, one action). Do not present forecasts as booked facts."
      : ""
  }`;
}

function fallbackArgs(
  name: string,
  customer: string,
  vendor: string,
  product?: string,
  productLine?: string,
  question?: string,
  whyDownContext?: unknown,
  salesmanScope?: SalesmanScope | null
) {
  const args: Record<string, string> = {};
  if (customer && name.indexOf("customer") >= 0) args.customer = customer;
  if (customer && name.indexOf("get_crm_") === 0) args.nteCustomerId = customer;
  if (vendor && name.indexOf("vendor") >= 0) args.vendor = vendor;
  if (product && askToolAcceptsProduct(name)) args.product = product;
  if (productLine && productLine !== "all" && name.indexOf("product_line") >= 0) args.productLine = productLine;
  if (!args.nteCustomerId && (name === "get_crm_meeting_prep" || name === "get_crm_account_prep")) {
    const named = namedAccountFromPrepMeetingQuestion(String(question || ""));
    if (named) args.nteCustomerId = named;
  }
  const why = sanitizeWhyDownContext(whyDownContext);
  if (name === "get_kpi_why_down" && why) {
    if (why.compare) args.compare = why.compare;
    if (why.entityKind === "customer" && why.entityId) args.customer = why.entityId;
    else if (why.customer) args.customer = why.customer;
    if (why.entityKind === "salesman" && why.entityId) args.salesman = scopedSalesmanFilterValue(why.entityId, salesmanScope);
    else if (why.salesman) args.salesman = scopedSalesmanFilterValue(why.salesman, salesmanScope);
  }
  if (name === "run_what_if" && question) args.question = question;
  return Object.keys(args).length ? JSON.stringify(args) : "{}";
}

function fallbackToolCalls(
  question: string,
  customer: string,
  vendor: string,
  predictMode?: boolean,
  product?: string,
  productLine?: string,
  surface?: string,
  whyDownContext?: unknown,
  salesmanScope?: SalesmanScope | null,
  allowCrm?: boolean
) {
  const names = isCrmAskSurface(surface)
    ? suggestCrmAskTools(question)
    : isCollectionsAskSurface(surface)
      ? suggestCollectionsAskTools(question)
      : suggestAskTools(question);
  if (allowCrm === false) {
    for (let i = names.length - 1; i >= 0; i--) {
      if (names[i].indexOf("get_crm_") === 0) names.splice(i, 1);
    }
  }
  if (predictMode && isCrmAskSurface(surface) && allowCrm !== false && names.indexOf("get_crm_predictions") < 0) {
    names.unshift("get_crm_predictions");
  }
  if (
    predictMode &&
    !isCollectionsAskSurface(surface) &&
    !isCrmAskSurface(surface) &&
    names.indexOf("get_predictions") < 0 &&
    names.indexOf("run_what_if") < 0
  ) {
    names.unshift("get_predictions");
  }
  const calls: { id: string; type: "function"; function: { name: string; arguments: string } }[] = [];
  for (let i = 0; i < names.length; i++) {
    calls.push({
      id: "ask-fallback-" + names[i],
      type: "function",
      function: { name: names[i], arguments: fallbackArgs(names[i], customer, vendor, product, productLine, question, whyDownContext, salesmanScope) },
    });
  }
  return calls;
}

function strOrAll(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  return text || "all";
}

function rawSalesmanTokens(ctx: AskContext): string[] {
  const out: string[] = [];
  function add(value: unknown) {
    const text = String(value == null ? "" : value).trim();
    if (!text || text.toLowerCase() === "all" || out.indexOf(text) >= 0) return;
    out.push(text);
  }
  add(ctx.salesman);
  const why = ctx.whyDownContext as { salesman?: unknown; entityKind?: unknown; entityId?: unknown; entityName?: unknown } | null;
  if (why) {
    add(why.salesman);
    if (why.entityKind === "salesman") {
      add(why.entityId);
      add(why.entityName);
    }
  }
  return out;
}

export async function runAskQuestion(input: AskQuestionInput): Promise<AskQuestionResult> {
  if (input.tenantScope) {
    bindRequestTenantScope({ scope: input.tenantScope, tenant: input.sessionTenant || null });
  }

  const question = String(input.question || "").trim();
  if (!question) {
    return { ok: false, status: 400, error: "Ask a question first." };
  }
  if (isAskByBranchQuestion(question)) {
    return {
      ok: true,
      answer: ASK_SALES_BY_BRANCH_UNSUPPORTED,
      sources: [],
      nextSteps: [],
      tools: [],
      chart: null,
    };
  }
  const deniedTenant = deniedAskTenantFromQuestion(question, input.tenantScope && input.tenantScope.tenantTags);
  if (deniedTenant) {
    return {
      ok: true,
      answer: askDeniedTenantMessage(deniedTenant),
      sources: [],
      nextSteps: [],
      tools: [],
      chart: null,
    };
  }
  const session = input.sessionTenant || null;
  const crmTenantId = resolveCrmTenantId({
    tenantId: session ? session.tenantId : input.tenantId,
    tenantCompanyTag: session ? session.tenantCompanyTag : input.companyTag,
  });
  const crmCompanyTag = (session && session.tenantCompanyTag) || input.companyTag || "";
  const actor = await resolveAskCrmActor({
    sessionTenant: session,
    briefOwnerUserId: input.briefOwnerUserId,
    tenantId: crmTenantId,
    companyTag: crmCompanyTag,
  });
  const crmScope = actor.crmScope;

  const year = defaultAskYear(input.year);
  const month = strOrAll(input.month);
  const period = resolveAskPeriod(question, { year: input.year, month: input.month }, new Date());
  const salesBookQuestion = isAskSalesBookQuestion(question);
  const namedRepQuestion = !!namedRepFromQuestion(question);
  const topCustomersQuestion = isAskTopCustomersQuestion(question);
  const periodLine =
    "Resolved period (America/New_York, already applied to sales tools; do not override with year/month): " +
    period.label +
    " " +
    period.startDate +
    " to " +
    period.endDate +
    ".";
  const salesmanScope = input.salesmanScope;
  const salesmanRaw = String(input.salesman == null ? "" : input.salesman).trim();
  const salesman =
    input.tenantScope && input.tenantScope.mode === "combined"
      ? salesmanRaw && salesmanRaw.toLowerCase() !== "all"
        ? salesmanRaw
        : "all"
      : scopedSalesmanFilterValue(input.salesman, salesmanScope);
  const branch = strOrAll(input.branch);
  const productLine = strOrAll(input.productLine);
  const priceGroup = strOrAll(input.priceGroup);
  const customer = String(input.customer || "").trim();
  const vendor = String(input.vendor || "").trim();
  const product = String(input.product || "").trim();
  const predictMode = !!input.predict;
  const surface = String(input.surface || "").trim();
  const selectedHistory = selectAskHistory(input.history, {
    dataAnswer: needsGrounding(question),
    scope: input.tenantScope,
    salesman: salesman,
  });
  const history = selectedHistory.forModel;
  const ctx: AskContext = {
    request: input.request,
    companyTag: input.companyTag,
    tenantScope: input.tenantScope,
    tenantId: input.tenantId != null ? String(input.tenantId) : "",
    year: year,
    month: month,
    salesman: salesman,
    branch: branch,
    productLine: productLine,
    priceGroup: priceGroup,
    customer: customer,
    vendor: vendor,
    product: product,
    allowedTabs: input.allowedTabs != null ? input.allowedTabs : null,
    isMaster: !!input.isMaster,
    scope: crmScope,
    question: question,
    whyDownContext: sanitizeWhyDownContext(input.whyDownContext),
    salesmanScope: salesmanScope,
    hasGlAccess: input.hasGlAccess,
    from: period.startDate,
    to: period.endDate,
    periodKey: period.key,
    periodLabel: period.label,
    sortDesc: period.sortDesc,
    periodLocked: askPeriodLocked(period, salesBookQuestion || topCustomersQuestion || namedRepQuestion),
    crmProductAllowed: actor.productAllowed,
  };
  const whyCtx = (ctx.whyDownContext || null) as WhyDownContext | null;
  const overlayDemo = await sessionDemoEnabled();

  function finishAskResult(
    rawAnswer: string,
    sourcesIn: AskSource[],
    nextStepsIn: AskNextStep[],
    toolsIn: string[],
    payloadsIn: unknown[],
    book: AskSalesBook | null,
    roster: AskSalesRow[] | null,
    customers: unknown
  ): AskQuestionOk {
    const dataForAnswer = topCustomersQuestion ? customers : book;
    const answer = applyAskSalesFinalAnswer(question, rawAnswer, dataForAnswer, payloadsIn, ctx.tenantScope, {
      leak: selectedHistory.leak,
      history: selectedHistory.raw,
      roster: roster,
      crmScope: crmScope,
    });
    const citedSources = isAskYtdSalesAndArOverdueQuestion(question)
      ? pickAskYtdSalesAndArOverdueSources(sourcesIn)
      : sourcesIn;
    const citedSteps = isAskYtdSalesAndArOverdueQuestion(question)
      ? pickAskYtdSalesAndArOverdueSteps(nextStepsIn)
      : nextStepsIn;
    let outAnswer = polishAskAnswer(answer);
    let outSources = sanitizeAskLinkList(citedSources.slice(0, 6));
    let outSteps = sanitizeAskLinkList(citedSteps.slice(0, 3));
    const guarded = applyAskSkuLinkGuard(outAnswer, outSources, outSteps, {
      product: product,
      tools: toolsIn,
    });
    outAnswer = guarded.answer;
    outSources = guarded.sources;
    outSteps = guarded.nextSteps;
    if (overlayDemo) {
      outAnswer = overlayAskSalesmanMentions(outAnswer, rawSalesmanTokens(ctx));
      outSources = overlayAskLinkList(outSources);
      outSteps = overlayAskLinkList(outSteps);
    }
    return {
      ok: true,
      answer: outAnswer,
      sources: outSources,
      nextSteps: outSteps,
      tools: toolsIn,
      chart: null,
    };
  }

  // Deterministic CRM pipeline answers run before the OpenAI key check so
  // "What is my open pipeline?" still returns Manager Dashboard figures
  // when no key / AI Gateway is configured. Main Ask and CRM Ask both
  // resolve crmScope on the server (never from client input).
  if (isAskCrmPipelineQuestion(question)) {
    if (!actor.productAllowed) {
      return {
        ok: true,
        answer: ASK_CRM_UNAVAILABLE,
        sources: [],
        nextSteps: [],
        tools: [],
        chart: null,
      };
    }
    if (!actor.allowCrmTools) {
      return {
        ok: true,
        answer: actor.denyReason || "I do not have a complete answer from the dashboards.",
        sources: [],
        nextSteps: [],
        tools: [],
        chart: null,
      };
    }
    const rawDash = await runAskTool("get_crm_open_opps_dash", ctx, {});
    if (isAskToolAuthDenied(rawDash)) {
      const status = rawDash.status === 403 ? 403 : 401;
      return {
        ok: false,
        status: status,
        error: String(rawDash.error || (status === 403 ? "Forbidden" : "Unauthorized")),
      };
    }
    let dashResult = overlayDemo ? applyDemoOverlay(rawDash, undefined, undefined, ctx.companyTag || null) : rawDash;
    if (overlayDemo) {
      dashResult = Object.assign({}, dashResult, {
        sources: overlayAskLinkList(dashResult.sources),
        nextSteps: overlayAskLinkList(dashResult.nextSteps),
      });
    }
    const dashPayload = dashResult.data != null ? dashResult.data : dashResult;
    return finishAskResult(
      "",
      dashResult.sources || [],
      dashResult.nextSteps || [],
      ["get_crm_open_opps_dash"],
      [dashPayload && typeof dashPayload === "object" ? markAskCrmOpenOppsDash(dashPayload) : dashPayload],
      null,
      null,
      null
    );
  }

  const { key: apiKey, url, model } = openaiAskConfig(input.request);
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error:
        "Ask Mike has no OpenAI credentials. In Vercel: set OPENAI_API_KEY for Production, or enable AI Gateway (OIDC), then Redeploy.",
    };
  }

  const messages: any[] = [
    {
      role: "system",
      content: systemPrompt(
        year,
        month,
        salesman,
        branch,
        customer,
        vendor,
        predictMode,
        productLine,
        priceGroup,
        product,
        surface,
        overlayDemo,
        periodLine
      ),
    },
    ...history.map(function (m) {
      return { role: m.role, content: m.content };
    }),
    {
      role: "user",
      content: question,
    },
  ];
  if (input.prepContext) {
    const prep = sanitizeAccountPrepContext(input.prepContext) || input.prepContext;
    const sourceNote =
      prep && typeof prep === "object" && "sourceNote" in prep
        ? String((prep as { sourceNote?: string }).sourceNote || "")
        : "";
    messages.push({
      role: "user",
      content:
        "Attached account prep context (use these facts only; do not invent numbers). " +
        (sourceNote ? sourceNote + " " : "") +
        "Skip missing beats.\n" +
        JSON.stringify(prep),
    });
  }
  if (whyCtx || isWhyDownQuestion(question)) {
    const whyShown = overlayDemo ? overlayWhyDownContextForDisplay(whyCtx) : whyCtx;
    messages.push({
      role: "user",
      content:
        "Attached Why is this down? context (use get_kpi_why_down and these on-screen facts; do not invent numbers).\n" +
        JSON.stringify(whyShown || { kind: "bi-why-down", compare: "mom" }),
    });
  }

  const tools = openaiAskTools({ surface: surface, allowCrm: actor.allowCrmTools });
  let answer = "";
  let sources: AskSource[] = [];
  let nextSteps: AskNextStep[] = [];
  const toolsCalled: string[] = [];
  const toolPayloads: unknown[] = [];
  let salesBook: AskSalesBook | null = null;
  let salesRoster: AskSalesRow[] | null = null;
  let customerData: unknown = null;
  let usedFallback = false;

  for (let i = 0; i < 8; i++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: model,
        temperature: 0,
        seed: 0,
        messages: messages,
        tools: tools,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, status: 500, error: (data && data.error && data.error.message) || "OpenAI request failed" };
    }

    const msg = data.choices && data.choices[0] && data.choices[0].message;
    if (!msg) {
      return { ok: false, status: 500, error: "No response from Mike" };
    }

    let toolCalls = msg.tool_calls && msg.tool_calls.length ? msg.tool_calls : null;
    if (!toolCalls && !usedFallback && needsGrounding(question)) {
      usedFallback = true;
      toolCalls = fallbackToolCalls(
        question,
        customer,
        vendor,
        predictMode,
        product,
        productLine,
        surface,
        ctx.whyDownContext,
        salesmanScope,
        actor.allowCrmTools
      );
      messages.push({
        role: "assistant",
        content: "",
        tool_calls: toolCalls,
      });
    } else if (toolCalls) {
      messages.push({ role: "assistant", content: msg.content || "", tool_calls: toolCalls });
    }

    if (toolCalls && toolCalls.length) {
      for (let c = 0; c < toolCalls.length; c++) {
        const call = toolCalls[c];
        const name = String((call.function && call.function.name) || "");
        if (name && toolsCalled.indexOf(name) < 0) toolsCalled.push(name);
        const args = parseArgs(call.function && call.function.arguments);
        const rawResult =
          name.indexOf("get_crm_") === 0 && !actor.allowCrmTools
            ? { ok: false, error: actor.denyReason || ASK_CRM_UNAVAILABLE }
            : await runAskTool(name, ctx, args);
        if (isAskToolAuthDenied(rawResult)) {
          const status = rawResult.status === 403 ? 403 : 401;
          return {
            ok: false,
            status: status,
            error: String(rawResult.error || (status === 403 ? "Forbidden" : "Unauthorized")),
          };
        }
        let result = overlayDemo ? applyDemoOverlay(rawResult, undefined, undefined, ctx.companyTag || null) : rawResult;
        if (overlayDemo) {
          result = Object.assign({}, result, {
            sources: overlayAskLinkList(result.sources),
            nextSteps: overlayAskLinkList(result.nextSteps),
          });
        }
        sources = mergeAskSources(sources, result.sources);
        nextSteps = mergeAskNextSteps(nextSteps, result.nextSteps);
        toolPayloads.push(result.data != null ? result.data : result);
        if (name === "get_sales" && result.ok && result.data) {
          if (Array.isArray(result.data.roster)) salesRoster = result.data.roster;
          salesBook = shapeAskSalesBook(result.data, {
            scope: ctx.tenantScope,
            sortDesc: period.sortDesc,
            question: question,
          });
        }
        if (name === "get_top_customers" && result.ok && result.data) {
          customerData = result.data;
        }
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }
      continue;
    }

    answer = String(msg.content || "").trim();
    break;
  }

  if ((salesBookQuestion || namedRepQuestion) && !salesBook) {
    const rawSales = await runAskTool("get_sales", ctx, {});
    if (isAskToolAuthDenied(rawSales)) {
      const status = rawSales.status === 403 ? 403 : 401;
      return {
        ok: false,
        status: status,
        error: String(rawSales.error || (status === 403 ? "Forbidden" : "Unauthorized")),
      };
    }
    let salesResult = overlayDemo ? applyDemoOverlay(rawSales, undefined, undefined, ctx.companyTag || null) : rawSales;
    if (overlayDemo) {
      salesResult = Object.assign({}, salesResult, {
        sources: overlayAskLinkList(salesResult.sources),
        nextSteps: overlayAskLinkList(salesResult.nextSteps),
      });
    }
    if (toolsCalled.indexOf("get_sales") < 0) toolsCalled.push("get_sales");
    sources = mergeAskSources(sources, salesResult.sources);
    nextSteps = mergeAskNextSteps(nextSteps, salesResult.nextSteps);
    toolPayloads.push(salesResult.data != null ? salesResult.data : salesResult);
    if (salesResult.ok && salesResult.data) {
      if (Array.isArray(salesResult.data.roster)) salesRoster = salesResult.data.roster;
      salesBook = shapeAskSalesBook(salesResult.data, {
        scope: ctx.tenantScope,
        sortDesc: period.sortDesc,
        question: question,
      });
    }
  }

  if (topCustomersQuestion && !customerData) {
    const rawCustomers = await runAskTool("get_top_customers", ctx, {});
    if (isAskToolAuthDenied(rawCustomers)) {
      const status = rawCustomers.status === 403 ? 403 : 401;
      return {
        ok: false,
        status: status,
        error: String(rawCustomers.error || (status === 403 ? "Forbidden" : "Unauthorized")),
      };
    }
    let customerResult = overlayDemo
      ? applyDemoOverlay(rawCustomers, undefined, undefined, ctx.companyTag || null)
      : rawCustomers;
    if (overlayDemo) {
      customerResult = Object.assign({}, customerResult, {
        sources: overlayAskLinkList(customerResult.sources),
        nextSteps: overlayAskLinkList(customerResult.nextSteps),
      });
    }
    if (toolsCalled.indexOf("get_top_customers") < 0) toolsCalled.push("get_top_customers");
    sources = mergeAskSources(sources, customerResult.sources);
    nextSteps = mergeAskNextSteps(nextSteps, customerResult.nextSteps);
    toolPayloads.push(customerResult.data != null ? customerResult.data : customerResult);
    if (customerResult.ok && customerResult.data) customerData = customerResult.data;
  }

  if (isAskFillBackorderQuestion(question)) {
    const needed = ["get_operations_overview", "get_ops_backorders"];
    for (let i = 0; i < needed.length; i++) {
      const name = needed[i];
      if (toolsCalled.indexOf(name) >= 0) continue;
      const rawOps = await runAskTool(name, ctx, {});
      if (isAskToolAuthDenied(rawOps)) {
        const status = rawOps.status === 403 ? 403 : 401;
        return {
          ok: false,
          status: status,
          error: String(rawOps.error || (status === 403 ? "Forbidden" : "Unauthorized")),
        };
      }
      let opsResult = overlayDemo ? applyDemoOverlay(rawOps, undefined, undefined, ctx.companyTag || null) : rawOps;
      if (overlayDemo) {
        opsResult = Object.assign({}, opsResult, {
          sources: overlayAskLinkList(opsResult.sources),
          nextSteps: overlayAskLinkList(opsResult.nextSteps),
        });
      }
      toolsCalled.push(name);
      sources = mergeAskSources(sources, opsResult.sources);
      nextSteps = mergeAskNextSteps(nextSteps, opsResult.nextSteps);
      toolPayloads.push(opsResult.data != null ? opsResult.data : opsResult);
    }
  }

  if (isAskYtdSalesAndArOverdueQuestion(question)) {
    const needed = ["get_sales", "get_ar_ap_summary"];
    for (let i = 0; i < needed.length; i++) {
      const name = needed[i];
      if (toolsCalled.indexOf(name) >= 0) continue;
      const rawExtra = await runAskTool(name, ctx, {});
      if (isAskToolAuthDenied(rawExtra)) {
        const status = rawExtra.status === 403 ? 403 : 401;
        return {
          ok: false,
          status: status,
          error: String(rawExtra.error || (status === 403 ? "Forbidden" : "Unauthorized")),
        };
      }
      let extraResult = overlayDemo
        ? applyDemoOverlay(rawExtra, undefined, undefined, ctx.companyTag || null)
        : rawExtra;
      if (overlayDemo) {
        extraResult = Object.assign({}, extraResult, {
          sources: overlayAskLinkList(extraResult.sources),
          nextSteps: overlayAskLinkList(extraResult.nextSteps),
        });
      }
      toolsCalled.push(name);
      sources = mergeAskSources(sources, extraResult.sources);
      nextSteps = mergeAskNextSteps(nextSteps, extraResult.nextSteps);
      toolPayloads.push(extraResult.data != null ? extraResult.data : extraResult);
      if (name === "get_sales" && extraResult.ok && extraResult.data) {
        if (Array.isArray(extraResult.data.roster)) salesRoster = extraResult.data.roster;
        salesBook = shapeAskSalesBook(extraResult.data, {
          scope: ctx.tenantScope,
          sortDesc: period.sortDesc,
          question: question,
        });
      }
    }
  }

  if (!answer) {
    answer =
      "I do not have a complete answer from the dashboards. Try a specific KPI such as YTD GP%, open PO $, or AR overdue, or open the matching dash.";
  }
  return finishAskResult(answer, sources, nextSteps, toolsCalled, toolPayloads, salesBook, salesRoster, customerData);
}
