import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CrmOpportunity } from "./opportunityModel";
import { buildOpenOpportunitiesDash } from "./opportunitiesDash";
import { WON_THIS_MONTH_BY_AUDIT } from "./wonDate";
import {
  CRM_HOMEPAGE_ASK_BOOK_QUESTION,
  CRM_HOMEPAGE_HERO,
  buildCrmHomepageKpis,
  crmHomepageActions,
  crmHomepageKpiCards,
  crmHomepageTileIds,
  crmHomepageTiles,
  crmHomepageWedge,
  emptyCrmHomepageKpis,
  formatCrmHomepageCount,
  formatCrmHomepageMoney,
  isNewProspect,
  isOpenProspectStatus,
} from "./homepage";
import { CRM_HOME_HREF } from "./nav";

const here = dirname(fileURLToPath(import.meta.url));

function opp(partial: Partial<CrmOpportunity> & Pick<CrmOpportunity, "id" | "name" | "stage">): CrmOpportunity {
  return {
    nteCustomerId: "",
    accountName: "",
    accountHref: null,
    contactId: "",
    stageRaw: partial.stage,
    amount: null,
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
    ...partial,
  };
}

test("CRM landing is /crm, not a coming-soon redirect", function () {
  const page = readFileSync(join(here, "../../crm/page.tsx"), "utf8");
  const alias = readFileSync(join(here, "../../crm/homepage/page.tsx"), "utf8");
  assert.equal(CRM_HOME_HREF, "/crm");
  assert.ok(page.indexOf("CrmHomepage") >= 0);
  assert.ok(page.indexOf("redirect(") < 0);
  assert.ok(page.indexOf("coming soon") < 0);
  assert.ok(alias.indexOf("redirect") >= 0);
  assert.ok(alias.indexOf("CRM_HOME_HREF") >= 0);
});

test("homepage KPIs use open opps, pipeline $, and cheap prospect/quote counts", function () {
  const now = new Date("2026-09-18T12:00:00.000Z");
  const dash = buildOpenOpportunitiesDash(
    [
      opp({ id: "1", name: "Lead", stage: "Lead", amount: 1000 }),
      opp({ id: "2", name: "Quote", stage: "Quote", amount: 4000, probability: 50 }),
      opp({ id: "3", name: "Won", stage: "Won", amount: 8000, closeDate: "2026-09-10" }),
    ],
    now
  );
  const kpis = buildCrmHomepageKpis({
    dash: dash,
    prospects: [
      { status: "open", createdAt: "2026-09-10T00:00:00.000Z" },
      { status: "open", createdAt: "2026-07-01T00:00:00.000Z" },
      { status: "converted", createdAt: "2026-09-15T00:00:00.000Z" },
    ],
    quotes: [{ status: "Open" }, { status: "Open" }],
    quotesCount: 12227,
    quotesConverted: 1223,
    now: now,
  });
  assert.equal(kpis.openOpportunities, 2);
  assert.equal(kpis.pipelineAmount, 5000);
  assert.equal(kpis.weightedPipelineAmount, 1000 * 0.2 + 4000 * 0.5);
  assert.equal(kpis.openProspects, 2);
  assert.equal(kpis.newProspects, 2);
  assert.equal(kpis.quotes, 12227);
  assert.equal(kpis.quotesConverted, 1223);
  assert.match(crmHomepageKpiCards(kpis).find(function (card) { return card.id === "quotes"; })?.subtitle || "", /10\.0% converted/);
  assert.match(crmHomepageKpiCards({ ...emptyCrmHomepageKpis(), quotes: 0 }).find(function (card) { return card.id === "quotes"; })?.subtitle || "", /No warehouse quotes/);
  assert.equal(formatCrmHomepageCount(kpis.openOpportunities), "2");
  assert.equal(formatCrmHomepageMoney(kpis.pipelineAmount), "$5,000");
  assert.equal(formatCrmHomepageCount(null), "—");
  assert.equal(formatCrmHomepageMoney(null), "—");
});

test("homepage launch cards surface CRM modules including Ask Mike", function () {
  const tiles = crmHomepageTiles(emptyCrmHomepageKpis());
  assert.deepEqual(crmHomepageTileIds(tiles), [
    "accounts",
    "contacts",
    "prospects",
    "opportunities",
    "quotes",
    "today",
    "route",
    "audit",
    "ask-mike",
  ]);
  const managerTiles = crmHomepageTiles(emptyCrmHomepageKpis(), { showCoaching: true });
  assert.deepEqual(crmHomepageTileIds(managerTiles), [
    "accounts",
    "contacts",
    "prospects",
    "opportunities",
    "quotes",
    "today",
    "route",
    "audit",
    "coaching",
    "ask-mike",
  ]);
  assert.equal(crmHomepageActions({ showCoaching: true })[3].id, "coaching");
  assert.equal(crmHomepageActions({ showCoaching: true })[3].href, "/crm/coaching");
  const cards = crmHomepageKpiCards(emptyCrmHomepageKpis());
  assert.deepEqual(
    cards.map(function (card) {
      return card.id;
    }),
    ["open-opps", "pipeline", "weighted", "prospects", "quotes"]
  );
  const actions = crmHomepageActions();
  assert.equal(actions[0].id, "ask");
  assert.equal(actions[0].label, "Ask your book");
  assert.equal(actions[0].askMike, true);
  assert.equal(actions[0].predict, undefined);
  assert.equal(actions[0].question, CRM_HOMEPAGE_ASK_BOOK_QUESTION);
  assert.equal(actions[1].id, "predict");
  assert.equal(actions[1].label, "Predict");
  assert.equal(actions[1].predict, true);
  assert.equal(actions[2].id, "today");
  assert.equal(actions[2].href, "/crm/today");
  assert.equal(actions[3].id, "route");
  assert.equal(actions[3].href, "/crm/route");
  assert.ok(
    actions.some(function (action) {
      return action.askMike === true;
    })
  );
  assert.equal(isOpenProspectStatus(""), true);
  assert.equal(isOpenProspectStatus("open"), true);
  assert.equal(isOpenProspectStatus("converted"), false);
  assert.equal(isNewProspect("2026-09-10T00:00:00.000Z", new Date("2026-09-18T00:00:00.000Z")), true);
  assert.equal(isNewProspect("2026-07-01T00:00:00.000Z", new Date("2026-09-18T00:00:00.000Z")), false);
});

test("homepage leads with Ask your book / Predict wedge, not Collections chrome", function () {
  const wedge = crmHomepageWedge();
  assert.equal(wedge.kicker, "Ask your book");
  assert.equal(wedge.title, "Ask Mike + Predict");
  assert.equal(wedge.ask.label, "Ask your book");
  assert.equal(wedge.ask.question, CRM_HOMEPAGE_ASK_BOOK_QUESTION);
  assert.equal(wedge.ask.predict, undefined);
  assert.equal(wedge.predict.label, "Predict");
  assert.equal(wedge.predict.predict, true);
  assert.equal(wedge.predict.question, "");
  assert.match(CRM_HOMEPAGE_HERO, /Ask your book/);
  assert.match(CRM_HOMEPAGE_HERO, /Predict/);
  assert.doesNotMatch(wedge.blurb, /Collections/i);
  assert.doesNotMatch(wedge.ask.hint, /Collections/i);
  assert.doesNotMatch(CRM_HOMEPAGE_ASK_BOOK_QUESTION, /Hermes/i);

  const page = readFileSync(join(here, "../../crm/page.tsx"), "utf8");
  const ui = readFileSync(join(here, "../../components/crm/CrmHomepage.tsx"), "utf8");
  const askIndex = ui.indexOf('aria-label="Ask your book"');
  const kpiIndex = ui.indexOf('aria-label="CRM KPIs"');
  assert.ok(askIndex >= 0, "Ask your book strip");
  assert.ok(kpiIndex > askIndex, "wedge leads KPI cards");
  assert.ok(ui.indexOf("predict: true") >= 0 || ui.indexOf("launchAskMike(wedge.predict.question, true)") >= 0);
  assert.ok(ui.indexOf("openAskMike") >= 0);
  assert.ok(page.indexOf("crmHomepageWedge") >= 0);
  assert.ok(page.indexOf("Ask your book") >= 0);
  assert.equal(ui.indexOf("CollectionsAskMike"), -1);
  assert.equal(ui.indexOf("CollectionsHomepage"), -1);
  assert.equal(ui.indexOf("manager-strip"), -1);
  assert.match(ui, /showManagerExceptions/);
  assert.match(ui, /CrmManagerExceptionsPanel/);
  assert.doesNotMatch(ui, /Hermes/i);
  assert.doesNotMatch(page, /Hermes/i);
  assert.doesNotMatch(ui, /ADD COLUMN|ALTER TABLE/i);
  assert.match(page, /loadCrmHomepage/);
  assert.match(page, /resolveCrmPageContext/);
  assert.match(page, /buildCrmSalesHome/);
  assert.match(ui, /CrmHomeDesk/);
  assert.match(ui, /DataTimestamp/);
  assert.match(page, /asOf=/);
});

test("home Won in month card reuses the dash win-date caption", function () {
  assert.equal(WON_THIS_MONTH_BY_AUDIT, "Won this month = by win date (audit).");
  const desk = readFileSync(join(here, "../../components/crm/CrmHomeDesk.tsx"), "utf8");
  const strip = readFileSync(join(here, "../../crm/opportunities/OpportunitiesKpiStrip.tsx"), "utf8");
  assert.match(desk, /Won in " \+ model\.monthLabel/);
  assert.match(desk, /caption=\{WON_THIS_MONTH_BY_AUDIT\}/);
  assert.match(strip, /subtitle=\{WON_THIS_MONTH_BY_AUDIT/);
  assert.match(desk, /mt-1\.5 text-xs leading-relaxed text-m-text-muted/);
  assert.match(strip, /mt-1\.5 text-xs leading-relaxed text-m-text-muted/);
});

test("CRM homepage Latest touches passes companyTag and book scope into listCrmActivity", function () {
  const src = readFileSync(join(here, "loadHomepage.ts"), "utf8");
  const at = src.indexOf("listCrmActivity(");
  assert.equal(at >= 0, true);
  const call = src.slice(at, src.indexOf(");", at) + 2);
  assert.match(call, /companyTag:\s*companyTag/);
  assert.match(call, /scope:\s*scope/);
  assert.doesNotMatch(call, /listCrmActivity\(\{\s*tenantId:\s*tenantId,\s*limit:\s*8\s*\}\)/);
});
