import type { CrmBookScope } from "../auth/crmRoles";
import { canUseCrmAsk, scopeCrmOpportunities } from "../auth/crmAcl";
import { canViewCrmCoaching, compactCrmCoachingForAsk } from "./coachingModel";
import { loadCrmCoaching } from "./coachingLoad";
import {
  assignmentVisibleToScope,
  serializeCrmAssignment,
  serializeCrmAssignmentHistory,
  serializeCrmTerritory,
} from "./assignment";
import {
  getCrmAccountAssignment,
  listCrmAccountAssignments,
  listCrmAssignmentHistory,
  listCrmTerritories,
} from "./assignmentStore";
import { listCrmAccounts, getCrmAccount } from "./accounts";
import { resolveCrmPredictTenants, resolveCrmTenantId } from "./accountsModel";
import { loadCrmAccountPrep } from "./accountPrepLoad";
import { namedAccountFromPrepMeetingQuestion } from "./meetingBrief";
import { loadCrmMeetingPrep } from "./meetingPrepLoad";
import { listCrmAuditEvents } from "./audit";
import { loadCrmContacts } from "./contacts";
import { compactQuoteConversionForAsk } from "./quoteConversion";
import { listCrmOpportunities, listCrmQuotes } from "./opportunities";
import { buildOpenOpportunitiesDash } from "./opportunitiesDash";
import { listCrmProspects } from "./prospects";
import { runCrmPredictions } from "../predictive/crm";
import { askMikePrediction } from "../predictive/public";
import {
  CRM_ASK_TOOL_NAMES,
  compactAccountsForAsk,
  compactAuditForAsk,
  compactContactsForAsk,
  compactOpenOppsDashForAsk,
  markAskCrmOpenOppsDash,
  compactOpportunitiesForAsk,
  compactProspectsForAsk,
  compactQuotesForAsk,
} from "./askMike";
import { CRM_ACCOUNTS_HREF, CRM_ACTIVITY_HREF, CRM_AUDIT_HREF, CRM_COACHING_HREF, CRM_CONTACTS_HREF } from "./nav";
import {
  CRM_OPPORTUNITIES_DASH_HREF,
  CRM_OPPORTUNITIES_HREF,
  CRM_QUOTES_HREF,
  crmOpportunitiesHref,
} from "./opportunityRoutes";
import { crmAccountsHref } from "./accountsRoutes";
import { crmContactsByAccountHref } from "./routes";
import type { TenantScope } from "../tenant-scope";

type CrmAskCtx = {
  request?: Request;
  companyTag: string | null;
  tenantId?: string | null;
  tenantScope?: TenantScope | null;
  customer?: string;
  isMaster?: boolean;
  scope?: CrmBookScope | null;
  crmProductAllowed?: boolean;
  question?: string;
};

type CrmAskToolResult = {
  ok: boolean;
  error?: string;
  data?: unknown;
  sources?: Array<{ label: string; href: string; metric?: string }>;
  nextSteps?: Array<{ label: string; href: string }>;
};

export type CrmAskToolDef = {
  name: (typeof CRM_ASK_TOOL_NAMES)[number];
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description?: string }>;
    required?: string[];
  };
  run: (ctx: CrmAskCtx, args: Record<string, unknown>) => Promise<CrmAskToolResult>;
};

export function crmAskRequireTenant(
  ctx: CrmAskCtx
): { ok: false; error: string } | { ok: true; tenantId: string; scope: CrmBookScope } {
  if (ctx.crmProductAllowed === false) {
    return { ok: false, error: "CRM is not available for this login." };
  }
  if (!ctx.scope || !canUseCrmAsk(ctx.scope)) {
    return { ok: false, error: "CRM book is not available for this login." };
  }
  const tenantId = resolveCrmTenantId({
    tenantId: ctx.tenantId,
    tenantCompanyTag: ctx.companyTag,
  });
  if (!tenantId) {
    return { ok: false, error: "Select a tenant" };
  }
  return { ok: true, tenantId: tenantId, scope: ctx.scope };
}

export function crmAskPredictScope(ctx: CrmAskCtx) {
  return resolveCrmPredictTenants({
    companyTag: ctx.companyTag,
    tenantId: String(ctx.companyTag || "").trim() ? ctx.tenantId : null,
    tenantTags: ctx.tenantScope ? ctx.tenantScope.tenantTags : null,
    tenantIds: ctx.tenantScope ? ctx.tenantScope.tenantIds : null,
  });
}

function requireTenant(ctx: CrmAskCtx) {
  return crmAskRequireTenant(ctx);
}

function argText(args: Record<string, unknown>, key: string) {
  const text = String(args[key] == null ? "" : args[key]).trim();
  return text && text !== "all" ? text : "";
}

function src(label: string, href: string, metric?: string): { label: string; href: string; metric?: string } {
  const row: { label: string; href: string; metric?: string } = { label: label, href: href };
  if (metric) row.metric = metric;
  return row;
}

function step(label: string, href: string) {
  return { label: label, href: href };
}

function scopedAccount(ctx: CrmAskCtx, args: Record<string, unknown>) {
  return (
    argText(args, "nteCustomerId") ||
    argText(args, "account") ||
    String(ctx.customer || "").trim() ||
    namedAccountFromPrepMeetingQuestion(String(ctx.question || "") || argText(args, "q"))
  );
}

export const CRM_ASK_TOOLS: CrmAskToolDef[] = [
  {
    name: "get_crm_meeting_prep",
    description:
      "60-second CRM meeting Brief: recent buy, YTD variance, open opportunities, and last CRM touch. Account-scoped. Status and $ only. Not the account talk-track.",
    parameters: {
      type: "object",
      properties: {
        nteCustomerId: { type: "string", description: "Account id (nteCustomerId or Inform cust_num)" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const nteCustomerId = scopedAccount(ctx, args);
      if (!nteCustomerId) {
        return { ok: false, error: "Open an account, or name the account to prep this meeting." };
      }
      const loaded = await loadCrmMeetingPrep({
        request: ctx.request || new Request("https://local.invalid/api/ask"),
        tenantId: gated.tenantId,
        companyTag: ctx.companyTag,
        tenantScope: ctx.tenantScope || null,
        accountId: nteCustomerId,
        scope: gated.scope,
      });
      if (!loaded.ok) return { ok: false, error: loaded.error };
      const context = loaded.context;
      return {
        ok: true,
        data: {
          // Stable ids must stay on the tool JSON so Demo overlay hashes the
          // same key as the account header (nteCustomerId) — not the Inform name.
          nteCustomerId: context.nteCustomerId,
          accountId: context.accountId,
          informCustomerId: context.informCustomerId,
          brief: context.brief,
          text: context.text,
          headline: context.headline,
          accountName: context.accountName,
          salesman: context.salesman,
          sources: context.sources,
          sourceNote: context.sourceNote,
          hrefs: context.hrefs,
        },
        sources: [
          src("CRM Account", context.hrefs.account, "meeting Brief"),
          src("Account variance", context.hrefs.variance, "YTD vs prior"),
        ],
        nextSteps: [
          step("Open this account", context.hrefs.account),
          step("Open pipeline", CRM_OPPORTUNITIES_HREF),
          step("Open Quotes", CRM_QUOTES_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_account_prep",
    description:
      "Prep this CRM account for a call: YTD variance, open opportunities, and last CRM notes as a 5-beat talk track. Account-scoped. Status and $ only.",
    parameters: {
      type: "object",
      properties: {
        nteCustomerId: { type: "string", description: "Account id (nteCustomerId or Inform cust_num)" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const nteCustomerId = scopedAccount(ctx, args);
      if (!nteCustomerId) {
        return { ok: false, error: "Open an account, or name the account to prep." };
      }
      const loaded = await loadCrmAccountPrep({
        request: ctx.request || new Request("https://local.invalid/api/ask"),
        tenantId: gated.tenantId,
        companyTag: ctx.companyTag,
        tenantScope: ctx.tenantScope || null,
        accountId: nteCustomerId,
        scope: gated.scope,
      });
      if (!loaded.ok) return { ok: false, error: loaded.error };
      const context = loaded.context;
      return {
        ok: true,
        data: {
          talkTrack: context.talkTrack,
          input: context.input,
          sources: context.sources,
          sourceNote: context.sourceNote,
          hrefs: context.hrefs,
        },
        sources: [
          src("CRM Account", context.hrefs.account, "prep talk track"),
          src("Account variance", context.hrefs.variance, "YTD vs prior"),
        ],
        nextSteps: [
          step("Open this account", context.hrefs.account),
          step("Open pipeline", CRM_OPPORTUNITIES_HREF),
          step("Open Activity notes", CRM_ACTIVITY_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_accounts",
    description:
      "Ask Mike CRM accounts from public.nte_customer: name, account number, status, credit hold. Signed-in book. CRM_DATABASE_URL.",
    parameters: {
      type: "object",
      properties: {
        q: { type: "string", description: "Optional search across account name / number" },
        nteCustomerId: { type: "string", description: "Optional single account id" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const nteCustomerId = scopedAccount(ctx, args);
      if (nteCustomerId && !argText(args, "q")) {
        const account = await getCrmAccount({
          tenantId: gated.tenantId,
          companyTag: ctx.companyTag,
          nteCustomerId: nteCustomerId,
          scope: gated.scope,
        });
        const data = compactAccountsForAsk(account ? [account] : []);
        return {
          ok: true,
          data: data,
          sources: [src("CRM Accounts", crmAccountsHref(nteCustomerId), "nte_customer")],
          nextSteps: [
            step("Open Accounts", CRM_ACCOUNTS_HREF),
            step("Open contacts for this account", crmContactsByAccountHref(nteCustomerId)),
            step("Open pipeline", CRM_OPPORTUNITIES_HREF),
          ],
        };
      }
      const listed = await listCrmAccounts({
        tenantId: gated.tenantId,
        companyTag: ctx.companyTag,
        q: argText(args, "q") || nteCustomerId,
        limit: 40,
        scope: gated.scope,
      });
      const data = compactAccountsForAsk(listed);
      return {
        ok: true,
        data: data,
        sources: [src("CRM Accounts", CRM_ACCOUNTS_HREF, "nte_customer")],
        nextSteps: [
          step("Open Accounts", CRM_ACCOUNTS_HREF),
          step("Open Contacts", CRM_CONTACTS_HREF),
          step("Open pipeline", CRM_OPPORTUNITIES_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_contacts",
    description:
      "Ask Mike CRM customer contacts from public.nte_contacts (party_type = customer; vendors excluded): name, email, phone, title, account. Signed-in book. CRM_DATABASE_URL.",
    parameters: {
      type: "object",
      properties: {
        q: { type: "string", description: "Optional name / email search" },
        nteCustomerId: { type: "string", description: "Optional account filter" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const nteCustomerId = scopedAccount(ctx, args);
      const loaded = await loadCrmContacts({
        partyType: "",
        contactType: "",
        name: "",
        email: "",
        q: argText(args, "q"),
        nteCustomerId: nteCustomerId,
        page: 1,
        pageSize: 20,
        lite: true,
        tenantId: ctx.tenantId,
        companyTag: ctx.companyTag,
        scope: gated.scope,
      });
      return {
        ok: true,
        data: compactContactsForAsk(loaded.contacts, loaded.total),
        sources: [src("CRM Contacts", CRM_CONTACTS_HREF, "nte_contacts")],
        nextSteps: [
          step("Open Contacts", nteCustomerId ? crmContactsByAccountHref(nteCustomerId) : CRM_CONTACTS_HREF),
          step("Open Accounts", CRM_ACCOUNTS_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_prospects",
    description:
      "Ask Mike CRM prospects from public.crm_prospects — companies that are not accounts yet. Signed-in book.",
    parameters: {
      type: "object",
      properties: {
        q: { type: "string", description: "Optional company / contact search" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const loaded = await listCrmProspects({
        tenantId: gated.tenantId,
        q: argText(args, "q"),
        limit: 40,
      });
      return {
        ok: true,
        data: compactProspectsForAsk(loaded.prospects),
        sources: [src("CRM Prospects", CRM_ACCOUNTS_HREF, "crm_prospects")],
        nextSteps: [
          step("Open Accounts (prospects live here)", CRM_ACCOUNTS_HREF),
          step("Open pipeline", CRM_OPPORTUNITIES_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_opportunities",
    description:
      "Ask Mike CRM opportunities from public.crm_opportunities: stage, amount, close date, owner, quotes. Signed-in book.",
    parameters: {
      type: "object",
      properties: {
        q: { type: "string", description: "Optional name / account search" },
        stage: { type: "string", description: "Optional stage: Lead, Quote, Won, Lost" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const stage = argText(args, "stage");
      const loaded = await listCrmOpportunities({
        tenantId: gated.tenantId,
        companyTag: ctx.companyTag,
        q: argText(args, "q") || scopedAccount(ctx, args),
        stage: stage,
        limit: 80,
        scope: gated.scope,
      });
      return {
        ok: true,
        data: compactOpportunitiesForAsk(loaded.opportunities, loaded.pipeline),
        sources: [src("CRM Opportunities", crmOpportunitiesHref({ stage: stage || null }), "crm_opportunities")],
        nextSteps: [
          step("Open pipeline", CRM_OPPORTUNITIES_HREF),
          step("Open Manager Dashboard", CRM_OPPORTUNITIES_DASH_HREF),
          step("Open Quotes", CRM_QUOTES_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_quotes",
    description:
      "Ask Mike CRM quotes from public.nte_quotes_h: open/expired/converted and $. Quote→order conversion: count, rate, days to convert, expired (warehouse lost), booked SO $ vs quote $. Signed-in book.",
    parameters: {
      type: "object",
      properties: {
        q: { type: "string", description: "Optional quote # / customer / booked SO search" },
        status: { type: "string", description: "Optional open | expired | converted" },
        opportunityId: { type: "string", description: "Optional opportunity filter (crm_quotes overlay only)" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const loaded = await listCrmQuotes({
        tenantId: gated.tenantId,
        companyTag: ctx.companyTag,
        q: argText(args, "q"),
        status: argText(args, "status") || null,
        opportunityId: argText(args, "opportunityId"),
        limit: 40,
        scope: gated.scope,
      });
      return {
        ok: true,
        data: Object.assign(compactQuotesForAsk(loaded.quotes), loaded.source.summary || {}, {
          conversion: compactQuoteConversionForAsk(loaded.source.summary && loaded.source.summary.conversion),
        }),
        sources: [src("CRM Quotes", CRM_QUOTES_HREF, "nte_quotes_h")],
        nextSteps: [
          step("Open Quotes", CRM_QUOTES_HREF),
          step("Open converted quotes", CRM_QUOTES_HREF + "?status=converted"),
          step("Open pipeline", CRM_OPPORTUNITIES_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_open_opps_dash",
    description:
      "Manager Dashboard: open $, weighted pipeline, aging buckets, conversion, won/lost MTD. Same numbers as /crm/opportunities/dash. Signed-in book.",
    parameters: {
      type: "object",
      properties: {},
    },
    run: async function (ctx) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const loaded = await listCrmOpportunities({
        tenantId: gated.tenantId,
        companyTag: ctx.companyTag,
        limit: 400,
        scope: gated.scope,
      });
      const scoped = scopeCrmOpportunities(loaded.opportunities, gated.scope);
      const dash = buildOpenOpportunitiesDash(scoped);
      return {
        ok: true,
        data: markAskCrmOpenOppsDash(compactOpenOppsDashForAsk(dash)),
        sources: [src("Manager Dashboard", CRM_OPPORTUNITIES_DASH_HREF, "open $ / weighted / aging")],
        nextSteps: [
          step("Open Manager Dashboard", CRM_OPPORTUNITIES_DASH_HREF),
          step("Open pipeline", CRM_OPPORTUNITIES_HREF),
          step("Open Quotes", CRM_QUOTES_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_audit",
    description:
      "CRM audit feed: who added a prospect, contact, opportunity, or quote, plus won/lost. Reads crm_audit_events. Signed-in book.",
    parameters: {
      type: "object",
      properties: {
        eventType: {
          type: "string",
          description: "Optional event type: prospect.created, contact.created, opportunity.created, quote.created, opportunity.won, opportunity.lost",
        },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const loaded = await listCrmAuditEvents({
        tenantId: gated.tenantId,
        eventType: argText(args, "eventType") || argText(args, "type"),
        limit: 20,
      });
      return {
        ok: true,
        data: compactAuditForAsk(loaded.events, loaded.total),
        sources: [src("CRM Audit", CRM_AUDIT_HREF, "creates + won/lost")],
        nextSteps: [
          step("Open Audit", CRM_AUDIT_HREF),
          step("Open Activity notes", CRM_ACTIVITY_HREF),
          step("Open pipeline", CRM_OPPORTUNITIES_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_predictions",
    description:
      "Ask Mike CRM Predict: rule-based forecasts (not facts) for pipeline slip, quote expiry, credit-hold stall, stalled prospects, and contact gaps. Each item has confidence, drivers, and one CRM action. Not BI sales forecasts.",
    parameters: {
      type: "object",
      properties: {
        type: {
          type: "string",
          description:
            "Optional predictor id: crm_pipeline_slip, crm_quote_expiry, crm_account_hold, crm_prospect_stall, crm_contact_gap",
        },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const predictScope = crmAskPredictScope(ctx);
      if (!predictScope.ok) return predictScope;
      const wanted = argText(args, "type").toLowerCase();
      const result = await runCrmPredictions({
        request: ctx.request || new Request("https://local.invalid/api/predict?surface=crm"),
        companyTag: predictScope.tenantTags[0] || null,
        tenantId: predictScope.tenantId,
        tenantTags: predictScope.tenantTags,
        year: "all",
        month: "all",
        salesman: "all",
        branch: "all",
        isMaster: ctx.isMaster,
        surface: "crm",
        scope: gated.scope,
      });
      const groups = wanted
        ? result.groups.filter(function (row) {
            return row.type === wanted;
          })
        : result.groups;
      const compact = groups.map(function (group) {
        return {
          type: group.type,
          typeLabel: group.typeLabel,
          skipped: group.skipped,
          skipReason: group.skipReason,
          items: group.items.slice(0, 5).map(function (item) {
            return askMikePrediction(item);
          }),
        };
      });
      const firstHref = result.predictions[0] && result.predictions[0].href;
      return {
        ok: true,
        data: {
          disclaimer: result.disclaimer,
          labeled: true,
          groups: compact,
        },
        sources: [
          src("Ask Mike CRM Predict", CRM_OPPORTUNITIES_DASH_HREF, "CRM-scoped forecasts"),
          src("Manager Dashboard", CRM_OPPORTUNITIES_DASH_HREF, "pipeline / aging"),
        ],
        nextSteps: firstHref
          ? [step("Open the top CRM forecast", firstHref), step("Open Manager Dashboard", CRM_OPPORTUNITIES_DASH_HREF)]
          : [step("Open Manager Dashboard", CRM_OPPORTUNITIES_DASH_HREF), step("Open pipeline", CRM_OPPORTUNITIES_HREF)],
      };
    },
  },
  {
    name: "get_crm_coaching",
    description:
      "Manager coaching workspace: conversion, pipeline coverage (open $ by stage/owner — no quota table), stale deals, follow-up compliance, salesperson leaderboard. Same numbers as /crm/coaching. Manager or master book only.",
    parameters: {
      type: "object",
      properties: {},
    },
    run: async function (ctx) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      if (!gated.scope || !canViewCrmCoaching(gated.scope)) {
        return { ok: false, error: "Coaching is for managers and masters. Salespeople stay on Today and the pipeline." };
      }
      const loaded = await loadCrmCoaching({ tenantId: gated.tenantId, scope: gated.scope });
      return {
        ok: true,
        data: compactCrmCoachingForAsk(loaded),
        sources: [src("Coaching", CRM_COACHING_HREF, "conversion / coverage / stale / follow-ups")],
        nextSteps: [
          step("Open Coaching", CRM_COACHING_HREF),
          step("Open Today", "/crm/today"),
          step("Open Manager Dashboard", CRM_OPPORTUNITIES_DASH_HREF),
        ],
      };
    },
  },
  {
    name: "get_crm_territories",
    description:
      "Ask Mike CRM territories: salesperson / geo / branch / customer-type coverage for the signed-in book. Read-only.",
    parameters: {
      type: "object",
      properties: {
        slsman: { type: "string", description: "Optional Inform salesperson code" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const slsman = argText(args, "slsman");
      const rows = await listCrmTerritories({
        tenantId: gated.tenantId,
        slsman: slsman || null,
        activeOnly: true,
      });
      const territories = rows
        .filter(function (row) {
          return assignmentVisibleToScope(gated.scope, { slsman: row.slsman });
        })
        .map(serializeCrmTerritory);
      return {
        ok: true,
        data: { count: territories.length, territories: territories },
        sources: [src("CRM Territories", CRM_ACCOUNTS_HREF, "coverage rules")],
        nextSteps: [step("Open Accounts", CRM_ACCOUNTS_HREF)],
      };
    },
  },
  {
    name: "get_crm_account_assignment",
    description:
      "Current Ask Mike CRM account owner (slsman / territory) for the signed-in book. Salespeople see assigned; managers team; admins all.",
    parameters: {
      type: "object",
      properties: {
        nteCustomerId: { type: "string", description: "Account id or Inform cust_num" },
        slsman: { type: "string", description: "Optional Inform salesperson code" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const customerNum = scopedAccount(ctx, args) || argText(args, "customerNum") || argText(args, "q");
      const slsman = argText(args, "slsman");
      if (customerNum && !slsman) {
        const row = await getCrmAccountAssignment({ tenantId: gated.tenantId, customerNum: customerNum });
        if (!row || !assignmentVisibleToScope(gated.scope, { slsman: row.slsman, customerNum: row.customerNum })) {
          return {
            ok: true,
            data: { count: 0, assignments: [] },
            sources: [src("CRM Assignments", crmAccountsHref(customerNum), "account owner")],
            nextSteps: [step("Open this account", crmAccountsHref(customerNum))],
          };
        }
        return {
          ok: true,
          data: { count: 1, assignments: [serializeCrmAssignment(row)] },
          sources: [src("CRM Assignments", crmAccountsHref(row.customerNum), "account owner")],
          nextSteps: [step("Open this account", crmAccountsHref(row.customerNum))],
        };
      }
      const rows = await listCrmAccountAssignments({
        tenantId: gated.tenantId,
        slsman: slsman || null,
        customerNum: customerNum || null,
      });
      const assignments = rows
        .filter(function (row) {
          return assignmentVisibleToScope(gated.scope, { slsman: row.slsman, customerNum: row.customerNum });
        })
        .map(serializeCrmAssignment);
      return {
        ok: true,
        data: { count: assignments.length, assignments: assignments },
        sources: [src("CRM Assignments", CRM_ACCOUNTS_HREF, "account owner")],
        nextSteps: [step("Open Accounts", CRM_ACCOUNTS_HREF)],
      };
    },
  },
  {
    name: "get_crm_assignment_history",
    description:
      "Ask Mike CRM account ownership moves: who reassigned, when, and from → to. Signed-in book only.",
    parameters: {
      type: "object",
      properties: {
        nteCustomerId: { type: "string", description: "Account id or Inform cust_num" },
      },
    },
    run: async function (ctx, args) {
      const gated = requireTenant(ctx);
      if (!gated.ok) return gated;
      const customerNum = scopedAccount(ctx, args) || argText(args, "customerNum");
      const rows = await listCrmAssignmentHistory({
        tenantId: gated.tenantId,
        customerNum: customerNum || null,
        limit: 50,
      });
      const history = rows
        .filter(function (row) {
          return (
            assignmentVisibleToScope(gated.scope, { slsman: row.toSlsman, customerNum: row.customerNum }) ||
            assignmentVisibleToScope(gated.scope, { slsman: row.fromSlsman, customerNum: row.customerNum })
          );
        })
        .map(serializeCrmAssignmentHistory);
      return {
        ok: true,
        data: { count: history.length, history: history },
        sources: [src("CRM Assignment history", CRM_ACCOUNTS_HREF, "from → to")],
        nextSteps: [step("Open Accounts", CRM_ACCOUNTS_HREF)],
      };
    },
  },
];
