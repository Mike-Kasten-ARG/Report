import test from "node:test";
import assert from "node:assert/strict";
import type { CrmActivityNote } from "./activityModel";
import { buildCrmSalesHome, crmHomeGreeting } from "./home";
import type { CrmOpportunity } from "./opportunityModel";
import type { CrmProspect } from "./prospectModel";

const MORNING = new Date("2026-10-22T13:00:00.000Z");

function opp(partial: Partial<CrmOpportunity> & Pick<CrmOpportunity, "id" | "stage" | "name">): CrmOpportunity {
  return {
    nteCustomerId: "c1",
    accountName: "Acme",
    accountHref: "/crm/accounts/c1",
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
    createdAt: "2026-09-01",
    updatedAt: "",
    ...partial,
  } as CrmOpportunity;
}

test("greeting follows America/New_York and a readable name", function () {
  assert.equal(crmHomeGreeting("mike.smith@yb.com", MORNING), "Good morning, Mike Smith");
  assert.equal(crmHomeGreeting("", MORNING), "Good morning");
  assert.equal(crmHomeGreeting("mike", new Date("2026-10-22T18:00:00.000Z")), "Good afternoon, Mike");
  assert.equal(crmHomeGreeting("mike", new Date("2026-10-22T23:00:00.000Z")), "Good evening, Mike");
});

test("sales home puts past-due deals first and scores this month in New York", function () {
  const home = buildCrmSalesHome({
    username: "mike",
    tenantName: "Y&B",
    now: MORNING,
    opportunities: [
      opp({ id: "later", stage: "Lead", name: "Later Job", amount: 50, closeDate: "2026-12-15" }),
      opp({ id: "none", stage: "Quote", name: "No Date", amount: 10 }),
      opp({ id: "soon", stage: "Quote", name: "Soon Job", amount: 400, closeDate: "2026-10-28", probability: 50 }),
      opp({ id: "old", stage: "Lead", name: "Overdue Job", amount: 100, closeDate: "2026-10-01" }),
      opp({ id: "today", stage: "Lead", name: "Today Job", amount: 20, closeDate: "2026-10-22" }),
      opp({ id: "yday", stage: "Quote", name: "Yesterday Job", amount: 30, closeDate: "2026-10-21" }),
      opp({ id: "won", stage: "Won", name: "Won Job", amount: 500, closeDate: "2026-10-05" }),
      opp({ id: "oldwon", stage: "Won", name: "September", amount: 900, closeDate: "2026-09-30" }),
      opp({ id: "lost", stage: "Lost", name: "Lost Job", amount: 80, closeDate: "2026-10-02" }),
    ],
    notes: [
      {
        id: "n1",
        tenantId: "t",
        entityType: "account",
        entityId: "c1",
        entityName: "Acme",
        nteCustomerId: "c1",
        contactId: "",
        opportunityId: "",
        noteType: "call",
        subject: "Left a voicemail",
        body: "Left a voicemail",
        createdBy: "mike",
        createdAt: new Date(MORNING.getTime() - 2 * 60 * 60 * 1000).toISOString(),
        updatedAt: "",
        href: "/crm/accounts/c1",
      } satisfies CrmActivityNote,
    ],
    prospects: [
      { status: "open" } as CrmProspect,
      { status: "converted" } as CrmProspect,
      { status: "" } as CrmProspect,
    ],
  });

  assert.equal(home.greeting, "Good morning, Mike");
  assert.equal(home.dateLabel, "Thursday, October 22");
  assert.equal(home.tenantName, "Y&B");
  assert.equal(home.monthLabel, "October");
  assert.equal(home.openAmountLabel, "$610");
  assert.equal(home.openCountLabel, "6 open deals");
  assert.equal(home.weightedAmountLabel, "$262");
  assert.equal(home.wonAmountLabel, "$500");
  assert.equal(home.wonCountLabel, "1 deal");
  assert.equal(home.quotesConvertedLabel, "—");
  assert.equal(home.quotesTotalLabel, "—");
  assert.equal(home.pastDueCount, 2);
  assert.match(home.summary, /^2 deals are past their close date\./);
  assert.match(home.summary, /2 prospects are still waiting on an account\.$/);
  assert.deepEqual(
    home.deals.map(function (deal) {
      return deal.name + " · " + deal.whenLabel;
    }),
    [
      "Overdue Job · 21 days past due",
      "Yesterday Job · Due yesterday",
      "Today Job · Due today",
      "Soon Job · Due in 6 days",
      "No Date · No close date",
      "Later Job · Closes Dec 15",
    ]
  );
  assert.equal(home.deals[0].href, "/crm/opportunities/old");
  assert.equal(home.stageMix[0].stage, "Lead");
  assert.equal(home.stageMix[1].stage, "Quote");
  assert.equal(home.touches && home.touches[0].typeLabel, "Call");
  assert.equal(home.touches && home.touches[0].title, "Left a voicemail");
  assert.equal(home.touches && home.touches[0].meta, "mike · 2h ago");
});

test("home quote KPIs pass through converted / total when provided", function () {
  const home = buildCrmSalesHome({
    opportunities: [],
    now: MORNING,
    quotesConverted: 3,
    quotesTotal: 5,
  });
  assert.equal(home.quotesConverted, 3);
  assert.equal(home.quotesTotal, 5);
  assert.equal(home.quotesConvertedLabel, "3");
  assert.equal(home.quotesTotalLabel, "5");
});

test("a clear pipeline and a missing activity feed stay quiet", function () {
  const home = buildCrmSalesHome({
    opportunities: [],
    notes: null,
    prospects: [],
    now: MORNING,
  });
  assert.equal(home.summary, "The pipeline is clear.");
  assert.equal(home.openAmountLabel, "$0");
  assert.equal(home.pastDueCount, 0);
  assert.equal(home.deals.length, 0);
  assert.equal(home.touches, null);
  assert.equal(home.stageMix[0].share, 0);
  assert.equal(home.stageMix[1].share, 0);
});

test("home keeps only the first eight deals and flags a truncated prospect list", function () {
  const opportunities: CrmOpportunity[] = [];
  for (let i = 0; i < 10; i++) {
    opportunities.push(
      opp({
        id: "d" + i,
        stage: "Lead",
        name: "Deal " + String(i).padStart(2, "0"),
        amount: 10,
        closeDate: "2026-10-0" + ((i % 9) + 1),
      })
    );
  }
  const prospects: CrmProspect[] = [];
  for (let i = 0; i < 3; i++) prospects.push({ status: "open" } as CrmProspect);
  const home = buildCrmSalesHome({
    opportunities: opportunities,
    prospects: prospects,
    prospectsTruncated: true,
    notes: [],
    now: MORNING,
  });
  assert.equal(home.deals.length, 8);
  assert.equal(home.openDealCount, 10);
  assert.equal(home.touches && home.touches.length, 0);
  assert.match(home.summary, /At least 3 prospects are still waiting on an account\./);
});

test("homepage Latest touches ties on created_at sort by id DESC", function () {
  const stamp = "2026-09-16T05:00:00.000Z";
  const notes: CrmActivityNote[] = [];
  const ids = ["note-aaa", "note-bbb", "note-ccc", "note-ddd", "note-eee", "note-fff", "note-ggg"];
  for (let i = 0; i < ids.length; i++) {
    notes.push({
      id: ids[i],
      tenantId: "t",
      entityType: "account",
      entityId: "c1",
      entityName: "Acme",
      nteCustomerId: "c1",
      contactId: "",
      opportunityId: "",
      noteType: "note",
      subject: ids[i],
      body: ids[i],
      createdBy: "mike",
      createdAt: stamp,
      updatedAt: stamp,
      href: "/crm/activity",
    });
  }
  const home = buildCrmSalesHome({
    opportunities: [],
    notes: notes,
    prospects: [],
    now: MORNING,
  });
  assert.deepEqual(
    (home.touches || []).map(function (row) {
      return row.id;
    }),
    ["note-ggg", "note-fff", "note-eee", "note-ddd", "note-ccc", "note-bbb"]
  );
});
