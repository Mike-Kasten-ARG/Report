import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildOpportunityPipeline,
  formatCrmMoney,
  groupOpportunitiesByStage,
  isCrmOpportunityStage,
  opportunityMatchesAccountKeys,
  opportunityMatchesQuery,
  parseAmount,
  asCrmDateColumn,
  parseDateField,
  isWriteParseError,
  parseOpportunityStage,
  parseOpportunityWrite,
  parseProbability,
  parseQuoteWrite,
  pickColumn,
  quoteMatchesQuery,
  requireColumn,
  CRM_OPPORTUNITY_STAGES,
  CRM_OPEN_OPPORTUNITY_STAGES,
  isOpenOpportunityStage,
  isRetiredQualifiedStage,
  hasRequiredNextAction,
  opportunityPatchFields,
  requireNextActionForStage,
  requireStageChangeNextAction,
} from "./opportunityModel";
import {
  CRM_OPPORTUNITIES_API_HREF,
  CRM_OPPORTUNITIES_DASH_API_HREF,
  CRM_OPPORTUNITIES_DASH_HREF,
  CRM_OPPORTUNITIES_HREF,
  CRM_OPPORTUNITIES_VARIANCE_API_HREF,
  crmOpportunityVarianceApiHref,
  CRM_OPPORTUNITIES_TABLE,
  CRM_QUOTES_API_HREF,
  CRM_QUOTES_HREF,
  CRM_QUOTES_TABLE,
  CRM_ORDERS_HREF,
  CRM_WAREHOUSE_QUOTES_TABLE,
  crmOpportunitiesDashHref,
  crmOpportunitiesHref,
  crmNewOpportunityHref,
  crmOpportunityAccountHref,
  crmOpportunityApiHref,
  accountKeysFromParams,
  crmOpportunitiesApiHref,
  crmOpportunityHref,
  crmOpportunityNextActionApiHref,
  crmOpportunityStageHref,
  crmOrderHref,
  crmQuoteApiHref,
  crmQuoteHref,
  crmQuotesHref,
  quoteStatusFromParams,
  searchQueryFromParams,
  stageQueryFromParams,
} from "./opportunityRoutes";
import { CRM_ACCOUNTS_HREF, CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "./accountsRoutes";
import { crmDatabaseUrlFromEnv, requireNteTenantMatchers } from "./accountsModel";
import { TenantAuthError } from "../auth/tenantAuthError";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";
import { opportunityJoin, quoteJoin } from "./opportunities";
import { fetchCrmQuotes } from "./quotesClient";

test("opportunity routes prefer /crm/opportunities and Account nteCustomerId links", function () {
  assert.equal(CRM_OPPORTUNITIES_HREF, "/crm/opportunities");
  assert.equal(CRM_OPPORTUNITIES_API_HREF, "/api/crm/opportunities");
  assert.equal(CRM_OPPORTUNITIES_DASH_HREF, "/crm/opportunities/dash");
  assert.equal(CRM_OPPORTUNITIES_DASH_API_HREF, "/api/crm/opportunities/dash");
  assert.equal(CRM_OPPORTUNITIES_VARIANCE_API_HREF, "/api/crm/opportunities/variance");
  assert.equal(crmOpportunityVarianceApiHref(["a1", "b2"]), "/api/crm/opportunities/variance?ids=a1,b2");
  assert.equal(crmOpportunityVarianceApiHref([]), "/api/crm/opportunities/variance");
  assert.equal(CRM_QUOTES_HREF, "/crm/quotes");
  assert.equal(CRM_QUOTES_API_HREF, "/api/crm/quotes");
  assert.equal(CRM_OPPORTUNITIES_TABLE, "public.crm_opportunities");
  assert.equal(CRM_QUOTES_TABLE, "public.crm_quotes");
  assert.equal(crmOpportunityHref("opp-1"), "/crm/opportunities/opp-1");
  assert.equal(crmOpportunityHref("a/b"), "/crm/opportunities/a%2Fb");
  assert.equal(crmOpportunityHref("  "), CRM_OPPORTUNITIES_HREF);
  assert.equal(crmOpportunityStageHref("opp-1", "Won"), "/crm/opportunities/opp-1?stage=Won");
  assert.equal(crmOpportunityStageHref("  ", "Won"), CRM_OPPORTUNITIES_HREF);
  assert.equal(crmOpportunityApiHref("opp-1"), "/api/crm/opportunities/opp-1");
  assert.equal(crmOpportunityNextActionApiHref("opp-9"), "/api/crm/opportunities/opp-9/next-action");
  assert.equal(crmOpportunityNextActionApiHref(""), CRM_OPPORTUNITIES_API_HREF);
  assert.equal(crmQuoteApiHref("q-1"), "/api/crm/quotes/q-1");
  assert.equal(crmQuoteApiHref(""), CRM_QUOTES_API_HREF);
  assert.equal(crmOpportunitiesHref({ q: "acme" }), "/crm/opportunities?q=acme");
  assert.equal(crmOpportunitiesHref({ q: "acme", stage: "Quote" }), "/crm/opportunities?q=acme&stage=Quote");
  assert.equal(crmOpportunitiesHref({ stale: true, staleDays: 21 }), "/crm/opportunities?stale=1&staleDays=21");
  assert.equal(crmOpportunitiesDashHref({ stale: true }), "/crm/opportunities/dash?stale=1");
  assert.equal(crmQuotesHref("Q-1"), "/crm/quotes?q=Q-1");
  assert.equal(crmQuoteHref("Q057475"), "/crm/quotes/Q057475");
  assert.equal(crmOrderHref("361064"), "/crm/orders/361064");
  assert.equal(CRM_ORDERS_HREF, "/crm/orders");
  assert.equal(CRM_WAREHOUSE_QUOTES_TABLE, "public.nte_quotes_h");
  assert.equal(crmQuotesHref({ q: "Q-1", status: "open" }), "/crm/quotes?q=Q-1&status=open");
  assert.equal(quoteStatusFromParams({ status: ["converted"] }), "converted");
  assert.equal(crmOpportunityAccountHref("cust-9"), "/crm/accounts/cust-9");
  assert.equal(crmOpportunityAccountHref("Acme / East"), "/crm/accounts/Acme%20%2F%20East");
  assert.equal(crmOpportunityAccountHref(""), null);
  assert.equal(crmNewOpportunityHref("0000238"), "/crm/opportunities?new=1&nteCustomerId=0000238");
  assert.ok(String(crmOpportunityAccountHref("abc")).indexOf(CRM_ACCOUNTS_HREF) === 0);
  assert.equal(searchQueryFromParams({ q: "  beta  " }), "beta");
  assert.equal(stageQueryFromParams({ stage: ["Quote"] }), "Quote");
});

test("pipeline stages are Lead → Quote → Won/Lost; Qualified maps to Quote", function () {
  assert.deepEqual(CRM_OPPORTUNITY_STAGES, ["Lead", "Quote", "Won", "Lost"]);
  assert.deepEqual(CRM_OPEN_OPPORTUNITY_STAGES, ["Lead", "Quote"]);
  assert.equal(parseOpportunityStage("Lead"), "Lead");
  assert.equal(parseOpportunityStage("qualified"), "Quote");
  assert.equal(parseOpportunityStage("Qualified"), "Quote");
  assert.equal(parseOpportunityStage("QUOTE"), "Quote");
  assert.equal(parseOpportunityStage("closed-won"), "Won");
  assert.equal(parseOpportunityStage("Closed Lost"), "Lost");
  assert.equal(parseOpportunityStage(""), "Lead");
  assert.equal(parseOpportunityStage("unknown-stage"), "Lead");
  assert.equal(isCrmOpportunityStage("Won"), true);
  assert.equal(isCrmOpportunityStage("Qualified"), false);
  assert.equal(isCrmOpportunityStage("Open"), false);
  assert.equal(isOpenOpportunityStage("Quote"), true);
  assert.equal(isOpenOpportunityStage("Won"), false);
  assert.equal(isRetiredQualifiedStage("qualified"), true);
});

test("pipeline grouping and totals", function () {
  const rows = [
    {
      id: "1",
      nteCustomerId: "c1",
      accountName: "Acme",
      accountHref: "/crm/accounts/c1",
      contactId: "",
      name: "Forklift",
      stage: "Quote" as const,
      stageRaw: "Quote",
      amount: 12000,
      closeDate: "2026-10-01",
      probability: 40,
      owner: "Pat",
      notes: "",
      lostReason: "",
      nextAction: "",
      nextActionDue: "",
      quoteCount: 2,
      createdAt: "",
      updatedAt: "",
    },
    {
      id: "2",
      nteCustomerId: "c2",
      accountName: "Beta",
      accountHref: "/crm/accounts/c2",
      contactId: "",
      name: "Hose kit",
      stage: "Lead" as const,
      stageRaw: "Lead",
      amount: 500,
      closeDate: "",
      probability: null,
      owner: "",
      notes: "",
      lostReason: "",
      nextAction: "",
      nextActionDue: "",
      quoteCount: 0,
      createdAt: "",
      updatedAt: "",
    },
  ];
  const grouped = groupOpportunitiesByStage(rows);
  assert.equal(grouped.Lead.length, 1);
  assert.equal(grouped.Quote.length, 1);
  assert.equal(grouped.Won.length, 0);
  const pipeline = buildOpportunityPipeline(rows);
  assert.equal(pipeline.totals.count, 2);
  assert.equal(pipeline.totals.amount, 12500);
  assert.equal(opportunityMatchesQuery(rows[0], "fork"), true);
  assert.equal(opportunityMatchesQuery(rows[0], "acme"), true);
  assert.equal(opportunityMatchesQuery(rows[0], "zzz"), false);
  assert.equal(quoteMatchesQuery({ quoteNumber: "Q-9", name: "Forklift", accountName: "Acme", opportunityName: "Forklift", status: "Open" }, "q-9"), true);
  assert.equal(opportunityMatchesAccountKeys(rows[0], ["c1"]), true);
  assert.equal(opportunityMatchesAccountKeys({ nteCustomerId: "uuid-1", informCustomerId: "0000238" }, ["0000238"]), true);
  assert.equal(opportunityMatchesAccountKeys({ nteCustomerId: "uuid-1", accountName: "NET POWER" } as any, ["0000238"]), false);
  assert.deepEqual(accountKeysFromParams({ accountKeys: "0000238,uuid-1,0000238" }), ["0000238", "uuid-1"]);
  assert.equal(crmOpportunitiesApiHref({ accountKeys: ["0000238", "uuid-1"] }), "/api/crm/opportunities?accountKeys=0000238%2Cuuid-1");
});

test("column picker and parsers", function () {
  const available = new Set(["id", "nte_customer_id", "stage", "amount", "expected_close_date"]);
  assert.equal(pickColumn(available, ["customer_id", "nte_customer_id"]), "nte_customer_id");
  assert.equal(requireColumn(available, ["id"], "id"), "id");
  assert.throws(function () {
    requireColumn(available, ["missing"], "x");
  }, /Missing x/);
  assert.equal(parseAmount("1,200.50"), 1200.5);
  assert.equal(parseAmount(null), null);
  assert.equal(parseProbability(0.4), 40);
  assert.equal(parseProbability(40), 40);
  assert.equal(parseDateField("2026-09-16T12:00:00.000Z"), "2026-09-16");
  assert.equal(asCrmDateColumn(new Date("2026-09-01T00:00:00Z")), "2026-09-01");
  assert.equal(asCrmDateColumn("2026-09-01"), "2026-09-01");
  assert.equal(asCrmDateColumn("2026-09-01T00:00:00.000Z"), "2026-09-01");
  assert.equal(asCrmDateColumn("2026-11-01T03:30:00Z"), "2026-11-01T03:30:00Z");
  assert.equal(formatCrmMoney(1200), "$1,200");
  assert.equal(formatCrmMoney(-36.61), "-$36.61");
  assert.equal(String(formatCrmMoney(-36.61)).indexOf("$-"), -1);
  assert.equal(formatCrmMoney(null), "—");
});

test("parseOpportunityWrite and parseQuoteWrite accept create/edit bodies", function () {
  const created = parseOpportunityWrite({
    name: "Forklift",
    stage: "qualified",
    nte_customer_id: "cust-1",
    amount: "1,200",
    close_date: "2026-10-01",
    probability: 0.4,
  });
  assert.equal(isWriteParseError(created), false);
  if (!isWriteParseError(created)) {
    assert.equal(created.name, "Forklift");
    assert.equal(created.stage, "Quote");
    assert.equal(created.nteCustomerId, "cust-1");
    assert.equal(created.amount, 1200);
    assert.equal(created.closeDate, "2026-10-01");
    assert.equal(created.probability, 40);
    assert.equal(created.nextAction, "");
    assert.equal(created.nextActionDue, "");
  }
  const nextAction = parseOpportunityWrite(
    { name: "Forklift", next_action: "Call buyer", next_action_due: "2026-09-20" },
    { requireName: false }
  );
  assert.equal(isWriteParseError(nextAction), false);
  if (!isWriteParseError(nextAction)) {
    assert.equal(nextAction.nextAction, "Call buyer");
    assert.equal(nextAction.nextActionDue, "2026-09-20");
  }
  const liveAlias = parseOpportunityWrite(
    { name: "Forklift", nextAction: "Send cut sheet", next_action_at: "2026-09-19" },
    { requireName: false }
  );
  assert.equal(isWriteParseError(liveAlias), false);
  if (!isWriteParseError(liveAlias)) {
    assert.equal(liveAlias.nextAction, "Send cut sheet");
    assert.equal(liveAlias.nextActionDue, "2026-09-19");
  }
  const camelAt = parseOpportunityWrite(
    { name: "Forklift", next_action: "Ping buyer", nextActionAt: "2026-09-21" },
    { requireName: false }
  );
  assert.equal(isWriteParseError(camelAt), false);
  if (!isWriteParseError(camelAt)) {
    assert.equal(camelAt.nextActionDue, "2026-09-21");
  }
  assert.equal(hasRequiredNextAction({ next_action: "Call", next_action_at: "2026-09-20" }), true);
  assert.equal(
    requireStageChangeNextAction({ from: "Lead", to: "Quote", nextAction: "Call", nextActionAt: "2026-09-20" }),
    ""
  );
  assert.deepEqual(opportunityPatchFields({ next_action: "Call", next_action_at: "2026-09-20", stage: "Quote" }), [
    "nextAction",
    "nextActionDue",
    "stage",
  ]);
  assert.deepEqual(opportunityPatchFields({ nextActionAt: "2026-09-19", nextActionDue: "2026-09-21" }), [
    "nextActionDue",
  ]);
  assert.equal(requireNextActionForStage("Lead"), false);
  assert.equal(requireNextActionForStage("Quote"), true);
  assert.equal(requireNextActionForStage("Won"), true);
  assert.equal(requireNextActionForStage("Lost"), true);
  assert.equal(hasRequiredNextAction({ nextAction: "Call", nextActionDue: "2026-09-20" }), true);
  assert.equal(hasRequiredNextAction({ nextAction: "Call", nextActionDue: "" }), false);
  assert.match(
    requireStageChangeNextAction({ from: "Lead", to: "Quote", nextAction: "", nextActionDue: "2026-09-20" }),
    /Next action/
  );
  assert.match(
    requireStageChangeNextAction({ from: "Lead", to: "Won", nextAction: "Kickoff", nextActionDue: "" }),
    /due date/
  );
  assert.equal(
    requireStageChangeNextAction({
      from: "Lead",
      to: "Lost",
      nextAction: "Revisit Q1",
      nextActionDue: "2026-10-01",
    }),
    ""
  );
  assert.equal(
    requireStageChangeNextAction({ from: "Quote", to: "Quote", nextAction: "", nextActionDue: "" }),
    ""
  );
  const missing = parseOpportunityWrite({ stage: "Lead" });
  assert.equal(isWriteParseError(missing), true);
  const stageOnly = parseOpportunityWrite({ stage: "Won" }, { requireName: false });
  assert.equal(isWriteParseError(stageOnly), false);
  if (!isWriteParseError(stageOnly)) assert.equal(stageOnly.stage, "Won");
  const badBody = parseOpportunityWrite(null);
  assert.equal(isWriteParseError(badBody), true);
  const quote = parseQuoteWrite({
    opportunityId: "opp-1",
    quote_number: "Q-9",
    amount: 500,
    status: "Open",
  });
  assert.equal(isWriteParseError(quote), false);
  if (!isWriteParseError(quote)) {
    assert.equal(quote.opportunityId, "opp-1");
    assert.equal(quote.quoteNumber, "Q-9");
    assert.equal(quote.amount, 500);
    assert.equal(quote.status, "Open");
  }
  const quoteMissing = parseQuoteWrite({ name: "No parent" });
  assert.equal(isWriteParseError(quoteMissing), true);
});

test("opportunity book scope matches nte_customer cust_num or opportunity.owner codes", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "opportunities.ts"), "utf8");
  assert.match(src, /customerBookWhere/);
  assert.match(src, /ownerBookWhere/);
  assert.match(src, /opportunityBookWhere/);
  assert.match(src, /accountKeysWhere/);
  assert.match(src, /customerNums/);
  assert.match(src, /scope: opts\.scope/);
  assert.match(src, /listCrmOpportunityStages/);
  assert.match(src, /opts\.nteCustomerId/);
  assert.match(src, /o\.\$\{ident\(cols\.stage\)\}::text AS stage/);
  assert.match(src, /created_by/);
  assert.match(src, /created_by_id/);
  assert.match(src, /crmAuthenticatedActor/);
  assert.match(src, /crmRecordActorWrites/);
  const quotesApi = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../api/crm/quotes/route.ts"), "utf8");
  assert.match(quotesApi, /actorId: gated\.userId/);
  assert.match(quotesApi, /actorLabel: gated\.username/);
  assert.doesNotMatch(src, /customerSalesmanWhere/);
  assert.doesNotMatch(src, /CUST_SALESMAN/);
  assert.doesNotMatch(src, /ALTER TABLE/i);
});

test("quotes list is chrome-first and warehouse loader can skip the COUNT", function () {
  const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../crm/quotes/page.tsx"), "utf8");
  const client = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../crm/quotes/QuotesListClient.tsx"), "utf8");
  const api = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../api/crm/quotes/route.ts"), "utf8");
  const loader = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "opportunities.ts"), "utf8");
  assert.match(page, /QuotesListClient/);
  assert.match(page, /QuotesSearchForm/);
  assert.doesNotMatch(page, /listCrmQuotes|resolveCrmPageContext/);
  assert.match(client, /fetchCrmQuotes/);
  assert.match(client, /QuotesConversionPanel/);
  assert.match(client, /CrmEmptyState/);
  assert.match(client, /UiError/);
  assert.match(api, /parseLiteFlag/);
  assert.match(api, /skipSummary: lite/);
  assert.match(loader, /skipSummary: opts\.skipSummary/);
});

test("open opportunities page loads accounts in parallel with the pipeline", function () {
  const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../crm/opportunities/page.tsx"), "utf8");
  assert.match(page, /Promise\.all\(\[/);
  assert.match(page, /listCrmOpportunities/);
  assert.match(page, /listCrmAccounts/);
  assert.doesNotMatch(page, /commission/i);
});

test("pipeline and manager dash are split surfaces on the same book", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const page = readFileSync(join(here, "../../crm/opportunities/page.tsx"), "utf8");
  const dash = readFileSync(join(here, "../../crm/opportunities/dash/page.tsx"), "utf8");
  const panels = readFileSync(join(here, "../../crm/opportunities/OpportunitiesManagerPanels.tsx"), "utf8");
  const nav = readFileSync(join(here, "nav.ts"), "utf8");

  assert.match(page, /<h1[^>]*>Pipeline<\/h1>/);
  assert.match(page, /OpenOpportunitiesTable/);
  assert.match(page, /OpportunityPipeline/);
  assert.match(page, /OpportunityEditor/);
  assert.match(page, /scope: ctx\.scope/);
  assert.doesNotMatch(page, /OpportunitiesKpiStrip/);
  assert.doesNotMatch(page, /OpportunitiesSoftnessBar/);
  assert.doesNotMatch(page, /buildOpenOpportunitiesDash/);
  assert.doesNotMatch(page, /OpportunitiesManagerPanels/);

  assert.match(dash, /<h1[^>]*>Manager Dashboard<\/h1>/);
  assert.match(dash, /OpportunitiesKpiStrip/);
  assert.match(dash, /OpportunitiesManagerPanels/);
  assert.match(dash, /OpportunitiesSoftnessBar/);
  assert.match(dash, /buildOpenOpportunitiesDash/);
  assert.match(dash, /listCrmOpportunities/);
  assert.match(dash, /scope: ctx\.scope/);
  assert.match(dash, /QuotesConversionPanel/);
  assert.match(dash, /loadDashQuoteOrderPanel/);
  assert.doesNotMatch(dash, /OpenOpportunitiesTable/);
  assert.doesNotMatch(dash, /OpportunityPipeline/);
  assert.doesNotMatch(dash, /OpportunityEditor/);
  assert.doesNotMatch(dash, /QuotesTable/);

  assert.match(panels, /Rep performance/);
  assert.match(panels, /Aging/);
  assert.match(panels, /Forecast/);
  assert.doesNotMatch(panels, /OpenOpportunitiesTable/);

  assert.match(nav, /name: "Pipeline"/);
  assert.match(nav, /name: "Manager Dashboard"/);
  assert.match(nav, /CRM_OPPORTUNITIES_DASH_HREF/);
});

test("quotes client maps warehouse rows and never hides an API failure", async function () {
  const ok = await fetchCrmQuotes({ q: "Q1", status: "open", lite: true }, async function (url) {
    assert.match(String(url), /\/api\/crm\/quotes/);
    assert.match(String(url), /lite=1/);
    assert.match(String(url), /q=Q1/);
    assert.match(String(url), /status=open/);
    return {
      ok: true,
      status: 200,
      json: async function () {
        return {
          quotes: [{ id: "Q057475", quoteNumber: "Q057475", accountName: "S&E", amount: 1482.8, status: "open" }],
          truncated: true,
          summary: { total: 12425, open: 100, expired: 20, converted: 50, openAmount: 12 },
        };
      },
    } as Response;
  });
  assert.equal(ok.quotes.length, 1);
  assert.equal(ok.quotes[0].quoteNumber, "Q057475");
  assert.equal(ok.summary.total, 12425);
  assert.equal(ok.error, "");
  const failed = await fetchCrmQuotes({}, async function () {
    return {
      ok: false,
      status: 500,
      json: async function () {
        return { error: "quote book timed out" };
      },
    } as Response;
  });
  assert.equal(failed.quotes.length, 0);
  assert.equal(failed.error, "quote book timed out");
  assert.equal(failed.statusCode, 500);
});

test("opportunityJoin and quoteJoin lock joined rows to the base tenant_id UUID", function () {
  const opp = {
    nteCustomerId: "nte_customer_id",
    tenantId: "tenant_id",
    id: "id",
  };
  const quote = {
    opportunityId: "opportunity_id",
    nteCustomerId: "nte_customer_id",
    tenantId: "tenant_id",
  };
  const cust = { id: "id", name: "name", tenantId: "tenant_id", informCustomerId: null, accountNumber: null };
  const matchers = requireNteTenantMatchers(CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG);
  const params: unknown[] = [];
  const joined = opportunityJoin(opp as never, cust, matchers, params);
  assert.match(joined, /LEFT JOIN public\.nte_customer c/);
  assert.match(joined, /TRIM\(c\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.doesNotMatch(joined, /TRIM\(c\."tenant_id"::text\) = TRIM\(o\."tenant_id"::text\)/);
  assert.equal(opportunityJoin({ nteCustomerId: null, tenantId: "tenant_id" } as never, cust, matchers, []), "");
  assert.throws(
    function () {
      opportunityJoin(
        { nteCustomerId: "nte_customer_id", tenantId: "tenant_id" } as never,
        { id: "id", name: "name", tenantId: null, informCustomerId: null, accountNumber: null },
        matchers,
        []
      );
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
    }
  );
  const quoteParams: unknown[] = [];
  const quotes = quoteJoin(quote as never, opp as never, cust, matchers, quoteParams);
  assert.match(quotes, /LEFT JOIN public\.crm_opportunities o/);
  assert.match(quotes, /TRIM\(o\."tenant_id"::text\) = TRIM\(q\."tenant_id"::text\)/);
  assert.match(quotes, /TRIM\(c\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.doesNotMatch(quotes, /TRIM\(c\."tenant_id"::text\) = TRIM\(q\."tenant_id"::text\)/);
  assert.throws(
    function () {
      quoteJoin(
        { opportunityId: "opportunity_id", nteCustomerId: null, tenantId: null } as never,
        opp as never,
        cust,
        matchers,
        []
      );
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
    }
  );
});

test("list joins push matchers before LIMIT so the LIMIT param stays a number", function () {
  const opp = {
    nteCustomerId: "nte_customer_id",
    tenantId: "tenant_id",
    id: "id",
  };
  const quote = {
    opportunityId: "opportunity_id",
    nteCustomerId: "nte_customer_id",
    tenantId: "tenant_id",
  };
  const cust = { id: "id", name: "name", tenantId: "tenant_id", informCustomerId: null, accountNumber: null };
  const matchers = requireNteTenantMatchers(CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG);

  const oppParams: unknown[] = [CRM_YB_TENANT_ID];
  const oppJoin = opportunityJoin(opp as never, cust, matchers, oppParams);
  oppParams.push(400);
  const oppLimitSlot = oppParams.length;
  assert.equal(oppLimitSlot, 3);
  assert.equal(oppParams[oppLimitSlot - 1], 400);
  assert.equal(typeof oppParams[oppLimitSlot - 1], "number");
  assert.deepEqual(oppParams[oppLimitSlot - 2], [CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]);
  assert.match(oppJoin, /ANY\(\$2::text\[\]\)/);
  assert.doesNotMatch(oppJoin, /ANY\(\$3::text\[\]\)/);

  const quoteParams: unknown[] = [CRM_YB_TENANT_ID];
  const quoteJoinSql = quoteJoin(quote as never, opp as never, cust, matchers, quoteParams);
  quoteParams.push(80);
  const quoteLimitSlot = quoteParams.length;
  assert.equal(quoteLimitSlot, 3);
  assert.equal(quoteParams[quoteLimitSlot - 1], 80);
  assert.equal(typeof quoteParams[quoteLimitSlot - 1], "number");
  assert.deepEqual(quoteParams[quoteLimitSlot - 2], [CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]);
  assert.match(quoteJoinSql, /ANY\(\$2::text\[\]\)/);

  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "opportunities.ts"), "utf8");
  const listOpp = src.slice(src.indexOf("export async function listCrmOpportunities"));
  const listQuotes = src.slice(src.indexOf("export async function listCrmQuotes"));
  assert.match(listOpp, /const joinSql = opportunityJoin\([\s\S]*params\.push\(limit\)[\s\S]*const limitSlot = params\.length[\s\S]*LIMIT \$\$\{limitSlot\}/);
  assert.match(listQuotes, /const joinSql = quoteJoin\([\s\S]*params\.push\(limit\)[\s\S]*const limitSlot = params\.length[\s\S]*LIMIT \$\$\{limitSlot\}/);
  assert.doesNotMatch(listOpp, /params\.push\(limit\)[\s\S]{0,180}opportunityJoin\(/);
  assert.doesNotMatch(listQuotes, /params\.push\(limit\)[\s\S]{0,180}quoteJoin\(/);
});

test("opportunityJoin matches a yb-keyed customer to a UUID-keyed opportunity", function () {
  const matchers = requireNteTenantMatchers(CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG);
  assert.ok(matchers.indexOf(CRM_YB_COMPANY_TAG) >= 0);
  assert.ok(matchers.indexOf(CRM_YB_TENANT_ID) >= 0);
  const params: unknown[] = [];
  const sql = opportunityJoin(
    { nteCustomerId: "nte_customer_id", tenantId: "tenant_id" } as never,
    { id: "id", name: "name", tenantId: "tenant_id", informCustomerId: null, accountNumber: null },
    matchers,
    params
  );
  assert.match(sql, /LEFT JOIN public\.nte_customer c ON TRIM\(c\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.deepEqual(params, [[CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
  assert.throws(
    function () {
      opportunityJoin(
        { nteCustomerId: "nte_customer_id", tenantId: "tenant_id" } as never,
        { id: "id", name: "name", tenantId: "tenant_id", informCustomerId: null, accountNumber: null },
        [],
        []
      );
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
    }
  );
});

test("CRM_DATABASE_URL is required and must not equal BI DATABASE_URL", function () {
  assert.equal(crmDatabaseUrlFromEnv({ CRM_DATABASE_URL: "postgres://hermes/crm" }), "postgres://hermes/crm");
  assert.throws(function () {
    crmDatabaseUrlFromEnv({});
  }, /CRM_DATABASE_URL is not set/);
  assert.throws(function () {
    crmDatabaseUrlFromEnv({
      CRM_DATABASE_URL: "postgres://shared/db",
      DATABASE_URL: "postgres://shared/db",
    });
  }, /not DATABASE_URL/);
});
