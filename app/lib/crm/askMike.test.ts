import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CRM_ASK_DESK_SCOPE,
  CRM_ASK_STARTERS,
  CRM_ASK_TOOL_NAMES,
  CRM_ASK_WELCOME,
  compactAccountsForAsk,
  compactAuditForAsk,
  compactContactsForAsk,
  ASK_OPEN_DEALS_CAP,
  compactOpenOppsDashForAsk,
  compactOpportunitiesForAsk,
  compactProspectsForAsk,
  compactQuotesForAsk,
  crmAccountIdFromPath,
  crmAskContextNote,
  crmAskDeskAudienceCopy,
  crmAskDeskAudienceLead,
  crmAskHref,
  crmAskStarters,
  crmAskSurface,
  crmAskSurfaceLabel,
  crmAskSystemPrompt,
  isCrmAskSurface,
  suggestCrmAskTools,
} from "./askMike";
import { CRM_PREP_ACCOUNT_CHIP_LABEL, CRM_PREP_ACCOUNT_QUESTION, isPrepAccountQuestion } from "./accountTalkTrack";
import { CRM_PREP_MEETING_CHIP_LABEL, CRM_PREP_MEETING_QUESTION, isPrepMeetingQuestion } from "./meetingBrief";
import {
  CRM_ACTIVITY_HREF,
  CRM_AUDIT_HREF,
  CRM_CONTACTS_HREF,
} from "./nav";
import {
  CRM_OPPORTUNITIES_DASH_HREF,
  CRM_OPPORTUNITIES_HREF,
  CRM_QUOTES_HREF,
} from "./opportunityRoutes";

test("crmAskSurface maps every CRM page without sibling bleed", function () {
  assert.equal(crmAskSurface("/crm/accounts"), "accounts");
  assert.equal(crmAskSurface("/crm"), "home");
  assert.equal(crmAskSurface("/crm/homepage"), "home");
  assert.equal(crmAskSurface("/crm/accounts/nte-1"), "accounts");
  assert.equal(crmAskSurface("/crm/contacts"), "contacts");
  assert.equal(crmAskSurface("/crm/contacts/x"), "contacts");
  assert.equal(crmAskSurface("/crm/prospects"), "prospects");
  assert.equal(crmAskSurface("/crm/prospects/p-1"), "prospects");
  assert.equal(crmAskSurface("/crm/opportunities"), "opportunities");
  assert.equal(crmAskSurface("/crm/opportunities/o-1"), "opportunities");
  assert.equal(crmAskSurface("/crm/opportunities/dash"), "dash");
  assert.equal(crmAskSurface("/crm/quotes"), "quotes");
  assert.equal(crmAskSurface("/crm/quotes/Q057475"), "quotes");
  assert.equal(crmAskSurface("/crm/orders/361064"), "quotes");
  assert.equal(crmAskSurface("/crm/activity"), "activity");
  assert.equal(crmAskSurface("/crm/today"), "today");
  assert.equal(crmAskSurface("/crm/field"), "today");
  assert.equal(crmAskSurface("/crm/route"), "today");
  assert.equal(crmAskSurface("/crm/audit"), "audit");
  assert.equal(crmAskSurface("/crm/coaching"), "coaching");
  assert.equal(crmAskSurfaceLabel("home"), "Home");
  assert.equal(crmAskSurfaceLabel("accounts"), "Accounts");
  assert.equal(crmAskSurfaceLabel("contacts"), "Contacts");
  assert.equal(crmAskSurfaceLabel("prospects"), "Prospects");
  assert.equal(crmAskSurfaceLabel("opportunities"), "Pipeline");
  assert.equal(crmAskSurfaceLabel("quotes"), "Quotes");
  assert.equal(crmAskSurfaceLabel("dash"), "Manager Dashboard");
  assert.equal(crmAskSurfaceLabel("activity"), "Activity");
  assert.equal(crmAskSurfaceLabel("today"), "Today");
  assert.equal(crmAskSurfaceLabel("audit"), "Audit");
  assert.equal(crmAskSurfaceLabel("coaching"), "Coaching");
  assert.equal(crmAskHref("home"), "/crm");
  assert.equal(crmAskHref("accounts"), "/crm/accounts");
  assert.equal(crmAskHref("contacts"), CRM_CONTACTS_HREF);
  assert.equal(crmAskHref("opportunities"), CRM_OPPORTUNITIES_HREF);
  assert.equal(crmAskHref("quotes"), CRM_QUOTES_HREF);
  assert.equal(crmAskHref("dash"), CRM_OPPORTUNITIES_DASH_HREF);
  assert.equal(crmAskHref("activity"), CRM_ACTIVITY_HREF);
  assert.equal(crmAskHref("today"), "/crm/today");
  assert.equal(crmAskHref("audit"), CRM_AUDIT_HREF);
  assert.equal(crmAskHref("coaching"), "/crm/coaching");
  assert.equal(crmAccountIdFromPath("/crm/accounts/nte-1"), "nte-1");
  assert.equal(crmAccountIdFromPath("/crm/accounts"), "");
  assert.equal(crmAccountIdFromPath("/crm/contacts"), "");
});

test("Pipeline desk audience copy matches Master, tenant admin, and salesperson", function () {
  const scope = CRM_ASK_DESK_SCOPE;
  assert.equal(crmAskDeskAudienceLead({ isMaster: true, userType: "tenant_admin" }), "Master-only.");
  assert.equal(crmAskDeskAudienceLead({ isMaster: false, userType: "tenant_admin" }), "Tenant admin.");
  assert.equal(crmAskDeskAudienceLead({ isMaster: false, userType: "salesman" }), "Salesperson.");
  assert.equal(crmAskDeskAudienceLead({ isMaster: false, role: "master", userType: "tenant_admin" }), "Tenant admin.");
  assert.equal(crmAskDeskAudienceLead({ isMaster: false, role: "manager" }), "Manager book.");
  assert.equal(crmAskDeskAudienceLead({ isMaster: false, role: "salesperson" }), "Salesperson.");
  assert.equal(crmAskDeskAudienceLead({ pending: true, isMaster: true }), "");
  assert.equal(
    crmAskDeskAudienceCopy({ isMaster: true }),
    "Master-only. " + scope
  );
  assert.equal(
    crmAskDeskAudienceCopy({ isMaster: false, userType: "tenant_admin" }),
    "Tenant admin. " + scope
  );
  assert.equal(crmAskDeskAudienceCopy({ isMaster: false, userType: "tenant_admin" }).indexOf("Master-only."), -1);
  assert.equal(crmAskDeskAudienceCopy({ pending: true }).indexOf("Master-only."), -1);
  assert.equal(crmAskDeskAudienceCopy({ pending: true }), scope);

  const desk = readFileSync(join(process.cwd(), "app/components/CrmAskMikeDesk.tsx"), "utf8");
  assert.match(desk, /crmAskDeskAudienceCopy/);
  assert.match(desk, /useSession/);
  assert.equal(desk.indexOf("Master-only. Accounts"), -1);
  assert.match(desk, /Pipeline desk on every CRM route/);
});

test("each CRM surface has the five useful desk prompts", function () {
  assert.ok(CRM_ASK_WELCOME.indexOf("accounts") >= 0);
  assert.equal(CRM_ASK_STARTERS.length, 5);
  const labels = CRM_ASK_STARTERS.map(function (row) {
    return row.label;
  });
  assert.ok(labels.indexOf("Open pipeline") >= 0);
  assert.ok(labels.indexOf("Quotes out") >= 0);
  assert.ok(labels.indexOf("Credit hold") >= 0);
  assert.ok(labels.indexOf("Open prospects") >= 0);
  assert.ok(labels.indexOf("What changed") >= 0);
  const accounts = crmAskStarters("accounts");
  const audit = crmAskStarters("audit");
  assert.equal(accounts.length, 5);
  assert.deepEqual(accounts, audit);
  const onAccount = crmAskStarters("accounts", { accountId: "0000238" });
  assert.equal(onAccount.length, 7);
  assert.equal(onAccount[0].label, CRM_PREP_MEETING_CHIP_LABEL);
  assert.equal(onAccount[0].question, CRM_PREP_MEETING_QUESTION);
  assert.equal(onAccount[1].label, CRM_PREP_ACCOUNT_CHIP_LABEL);
  assert.equal(onAccount[1].question, CRM_PREP_ACCOUNT_QUESTION);
  assert.equal(crmAskStarters("accounts", { accountId: "" }).length, 5);
  assert.ok(crmAskContextNote("quotes").indexOf("Quotes") >= 0);
  assert.equal(crmAskContextNote("accounts"), "Ask Mike CRM · Accounts");
});

test("CRM system prompt stays off BI sales, Collections, and Hermes", function () {
  const prompt = crmAskSystemPrompt({ account: "A1" });
  assert.ok(prompt.indexOf("Ask Mike CRM") >= 0);
  assert.ok(prompt.indexOf("get_crm_accounts") >= 0);
  assert.ok(prompt.indexOf("get_crm_contacts") >= 0);
  assert.ok(prompt.indexOf("get_crm_prospects") >= 0);
  assert.ok(prompt.indexOf("get_crm_opportunities") >= 0);
  assert.ok(prompt.indexOf("get_crm_quotes") >= 0);
  assert.ok(prompt.indexOf("get_crm_open_opps_dash") >= 0);
  assert.ok(prompt.indexOf("get_crm_coaching") >= 0);
  assert.ok(prompt.indexOf("get_crm_audit") >= 0);
  assert.ok(prompt.indexOf("get_crm_predictions") >= 0);
  assert.ok(prompt.indexOf("get_crm_account_prep") >= 0);
  assert.ok(prompt.indexOf("get_crm_meeting_prep") >= 0);
  assert.ok(prompt.indexOf("get_crm_territories") >= 0);
  assert.ok(prompt.indexOf("get_crm_account_assignment") >= 0);
  assert.ok(prompt.indexOf("get_crm_assignment_history") >= 0);
  assert.ok(prompt.indexOf("60-second") >= 0);
  assert.ok(prompt.indexOf("talk track") >= 0);
  assert.ok(prompt.indexOf("~120 words") >= 0);
  assert.ok(prompt.indexOf("one-line opener") >= 0);
  assert.ok(prompt.indexOf("If a section has no data, say so and skip it.") >= 0);
  assert.ok(prompt.indexOf("never Collections notes, aging, or PTP") >= 0);
  assert.ok(prompt.indexOf("A1") >= 0);
  const predictPrompt = crmAskSystemPrompt({ account: "A1", predict: true });
  assert.ok(predictPrompt.indexOf("Predict mode") >= 0);
  assert.ok(predictPrompt.indexOf("get_predictions") < 0 || predictPrompt.indexOf("get_crm_predictions") >= 0);
  assert.ok(predictPrompt.indexOf("Do not call BI get_predictions") >= 0);
  assert.ok(prompt.indexOf("get_customer_360") < 0);
  assert.ok(prompt.indexOf("get_sales_scorecard") < 0);
  assert.ok(prompt.indexOf("get_collections_aging") < 0);
  assert.ok(prompt.indexOf("YTD GP") < 0);
  assert.ok(prompt.indexOf("Ask Mike CRM has no commissions") >= 0);
  assert.ok(prompt.indexOf("Never discuss commission, commission %, GP %, or pay") >= 0);
  assert.ok(prompt.indexOf("Quotes are status and $ only") >= 0);
  assert.ok(prompt.indexOf("no commissions") >= 0);
  assert.match(prompt, /Do not answer commissions/);
  assert.match(prompt, /Never yourcrm\.com/);
  assert.match(prompt, /Plain text only/);
  assert.match(prompt, /\*\*bold\*\*/);
  assert.ok(/not Hermes/i.test(prompt));
  assert.ok(isCrmAskSurface("crm"));
  assert.equal(isCrmAskSurface("collections"), false);
  assert.equal(isCrmAskSurface("bi"), false);
  assert.equal(CRM_ASK_TOOL_NAMES.length, 14);
  assert.ok(CRM_ASK_TOOL_NAMES.indexOf("get_crm_coaching") >= 0);
  assert.ok(CRM_ASK_TOOL_NAMES.indexOf("get_crm_predictions") >= 0);
  assert.ok(CRM_ASK_TOOL_NAMES.indexOf("get_crm_account_prep") >= 0);
  assert.ok(CRM_ASK_TOOL_NAMES.indexOf("get_crm_meeting_prep") >= 0);
});

test("compactAccountsForAsk flags credit hold without extra columns", function () {
  const compact = compactAccountsForAsk([
    { nteCustomerId: "1", name: "Acme", accountNumber: "100", status: "Active", creditHold: false },
    { nteCustomerId: "2", name: "Held", accountNumber: "200", status: "Hold", creditHold: true },
    { nteCustomerId: "", name: "skip" },
  ]);
  assert.equal(compact.count, 3);
  assert.equal(compact.creditHoldCount, 1);
  assert.equal(compact.top[0].href.indexOf("/crm/accounts/"), 0);
  assert.equal(compact.top[1].creditHold, true);
});

test("compactContactsForAsk and compactProspectsForAsk stay CRM-routed", function () {
  const contacts = compactContactsForAsk(
    [{ id: "c1", name: "Pat", email: "p@x", nteCustomerId: "nte-1", accountName: "Acme" }],
    12
  );
  assert.equal(contacts.count, 12);
  assert.ok(contacts.top[0].href.indexOf("/crm/contacts") === 0);
  assert.equal(contacts.top[0].accountHref, "/crm/accounts/nte-1");
  const prospects = compactProspectsForAsk([
    { id: "p1", companyName: "New Co", contactName: "Lee", status: "open" },
    { id: "p2", companyName: "Old Co", status: "converted" },
  ]);
  assert.equal(prospects.count, 2);
  assert.equal(prospects.openCount, 1);
  assert.ok(prospects.top[0].href.indexOf("/crm/accounts") === 0);
});

test("compact opportunity / quote / dash / audit payloads", function () {
  const opps = compactOpportunitiesForAsk(
    [
      { id: "o1", name: "Deal", stage: "Lead", amount: 100, accountName: "Acme", closeDate: "2026-10-01" },
      { id: "o2", name: "Quote deal", stage: "Quote", amount: 50 },
    ],
    { totals: { count: 2, amount: 150 } }
  );
  assert.equal(opps.count, 2);
  assert.equal(opps.amount, 150);
  assert.equal(opps.byStage.Lead.count, 1);
  assert.ok(opps.top[0].href.indexOf("/crm/opportunities/") === 0);

  const quotes = compactQuotesForAsk([
    {
      id: "q1",
      quoteNumber: "Q-1",
      name: "Pump",
      amount: 80,
      status: "open",
      opportunityId: "o1",
      opportunityName: "Deal",
    },
  ]);
  assert.equal(quotes.count, 1);
  assert.equal(quotes.amount, 80);
  assert.ok(quotes.top[0].href.indexOf("/crm/quotes/") === 0);
  assert.deepEqual(Object.keys(quotes.top[0]).sort(), [
    "amount",
    "href",
    "id",
    "name",
    "opportunityName",
    "quoteNumber",
    "status",
    "validUntil",
  ]);
  assert.doesNotMatch(JSON.stringify(quotes), /commission|gp2|gp_2|gpPct|gp %/i);

  const dash = compactOpenOppsDashForAsk({
    asOf: "2026-09-18",
    month: "2026-09",
    totalOpen: { count: 3, amount: 900 },
    openByStage: { Lead: { count: 2, amount: 400 }, Quote: { count: 1, amount: 500 } },
    weightedPipeline: { amount: 430 },
    wonMtd: { count: 1, amount: 200 },
    lostMtd: { count: 0, amount: 0 },
    conversion: { leads: 5, quoteReached: 2, won: 1, quoteOfLeadsPct: 40, wonOfLeadsPct: 20 },
    aging: [{ id: "overdue", label: "Overdue", count: 1, amount: 100 }],
    byOwner: [{ owner: "Pat", count: 2, amount: 600, weighted: 300 }],
    openOpportunities: [{ id: "o1", name: "Deal", stage: "Lead", amount: 400, closeDate: "2026-10-01" }],
  });
  assert.equal(dash.asOf, "2026-09-18");
  assert.equal(dash.totalOpen.amount, 900);
  assert.equal(dash.weightedPipeline, 430);
  assert.equal(dash.aging[0].id, "overdue");
  assert.equal(dash.topOpen[0].href.indexOf("/crm/opportunities/"), 0);
  assert.equal(dash.deals.length, 1);
  assert.equal(dash.deals[0].name, "Deal");
  assert.equal(dash.deals[0].amount, 400);

  const many: Array<{ id: string; name: string; stage: string; amount: number }> = [];
  for (let i = 0; i < ASK_OPEN_DEALS_CAP + 16; i++) {
    many.push({ id: "o" + String(i), name: "Deal " + String(i), stage: "Lead", amount: 1 });
  }
  const capped = compactOpenOppsDashForAsk({
    totalOpen: { count: many.length, amount: many.length },
    openOpportunities: many,
  });
  assert.equal(capped.deals.length, ASK_OPEN_DEALS_CAP);
  assert.ok(capped.deals.length < many.length);
  assert.ok(capped.topOpen.length <= 8);

  const audit = compactAuditForAsk(
    [{ eventType: "opportunity.won", summary: "Won Deal", actorLabel: "Pat", createdAt: "2026-09-17T12:00:00Z", entityHref: "/crm/opportunities/o1" }],
    4
  );
  assert.equal(audit.total, 4);
  assert.equal(audit.recent[0].createdAt, "2026-09-17");
  assert.equal(audit.recent[0].href, "/crm/opportunities/o1");
});

test("suggestCrmAskTools never routes to BI sales or Collections", function () {
  const names = suggestCrmAskTools("What is YTD GP% and who is on credit hold?");
  for (let i = 0; i < names.length; i++) {
    assert.equal(names[i].indexOf("get_crm_"), 0, names[i]);
  }
  assert.ok(names.indexOf("get_crm_accounts") >= 0);
  const pipeline = suggestCrmAskTools("What is on the open opportunities dash?");
  assert.ok(pipeline.indexOf("get_crm_open_opps_dash") >= 0);
  const openPipeline = suggestCrmAskTools("What is my open pipeline?");
  assert.ok(openPipeline.indexOf("get_crm_open_opps_dash") >= 0);
  assert.equal(openPipeline.some(function (name) { return name.indexOf("get_crm_") !== 0; }), false);
  const coaching = suggestCrmAskTools("How is follow-up compliance and win rate on the coaching leaderboard?");
  assert.ok(coaching.indexOf("get_crm_coaching") >= 0);
  const quotes = suggestCrmAskTools("What quotes are open?");
  assert.ok(quotes.indexOf("get_crm_quotes") >= 0);
  const quoteConversion = suggestCrmAskTools("What is our quote-to-order conversion rate and time to convert?");
  assert.ok(quoteConversion.indexOf("get_crm_quotes") >= 0);
  assert.equal(quoteConversion.indexOf("get_crm_open_opps_dash"), -1);
  const prospects = suggestCrmAskTools("What open prospects do we have?");
  assert.ok(prospects.indexOf("get_crm_prospects") >= 0);
  const audit = suggestCrmAskTools("What was just created, won, or lost in the CRM audit?");
  assert.ok(audit.indexOf("get_crm_audit") >= 0);
  const contacts = suggestCrmAskTools("Which contacts belong to this account?");
  assert.ok(contacts.indexOf("get_crm_contacts") >= 0);
  const prep = suggestCrmAskTools(CRM_PREP_ACCOUNT_QUESTION);
  assert.deepEqual(prep, ["get_crm_account_prep"]);
  assert.ok(isPrepAccountQuestion(CRM_PREP_ACCOUNT_QUESTION));
  assert.deepEqual(suggestCrmAskTools("Give me a talk track for this account"), ["get_crm_account_prep"]);
  assert.deepEqual(suggestCrmAskTools(CRM_PREP_MEETING_QUESTION), ["get_crm_meeting_prep"]);
  assert.ok(isPrepMeetingQuestion(CRM_PREP_MEETING_QUESTION));
  assert.deepEqual(suggestCrmAskTools("prep me for this meeting"), ["get_crm_meeting_prep"]);
  assert.equal(suggestCrmAskTools("prep me for this meeting").indexOf("get_crm_account_prep"), -1);
  const prepareQuote = suggestCrmAskTools("prepare a quote for this account");
  assert.ok(prepareQuote.indexOf("get_crm_quotes") >= 0);
  assert.equal(prepareQuote.indexOf("get_crm_account_prep"), -1);
  assert.equal(suggestCrmAskTools("prep inventory").indexOf("get_crm_account_prep"), -1);
  const territory = suggestCrmAskTools("Which NY retail territory does CT cover?");
  assert.ok(territory.indexOf("get_crm_territories") >= 0);
  const owner = suggestCrmAskTools("Who owns this account and what is the assignment history from to?");
  assert.ok(owner.indexOf("get_crm_account_assignment") >= 0);
  assert.ok(owner.indexOf("get_crm_assignment_history") >= 0);
  const predict = suggestCrmAskTools("Which opps are likely to slip and which quotes expire?");
  assert.ok(predict.indexOf("get_crm_predictions") >= 0);
  for (let i = 0; i < predict.length; i++) {
    assert.equal(predict[i].indexOf("get_crm_"), 0, predict[i]);
    assert.notEqual(predict[i], "get_predictions");
  }
  for (let i = 0; i < crmAskStarters("accounts").length; i++) {
    const tools = suggestCrmAskTools(crmAskStarters("accounts")[i].question);
    const hit = tools.some(function (name) {
      return name.indexOf("get_crm_") === 0;
    });
    assert.ok(hit, crmAskStarters("accounts")[i].label);
  }
});
