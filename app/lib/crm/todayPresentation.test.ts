import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCrmFieldFollowUp } from "./fieldPath";
import { todayItemTitle } from "./activitiesMvpModel";
import {
  applyTodaySalespersonLabels,
  formatTodayDueLabel,
  isCrmInternalId,
  stampTodayAccountCustNum,
  todayCardSecondaryId,
  todaySalespersonLabels,
} from "./todayPresentation";

const here = dirname(fileURLToPath(import.meta.url));

test("Today salesperson labels never use raw IDs as the primary title", function () {
  assert.equal(isCrmInternalId("15f130a1-65a2-45c3-8368-7c6f2acca868"), true);
  assert.equal(isCrmInternalId("opp-next:9"), true);
  assert.equal(isCrmInternalId("opp-9"), true);
  assert.equal(isCrmInternalId("1001"), true);
  assert.equal(isCrmInternalId("Acme HVAC"), false);

  assert.equal(todayItemTitle({ opportunityId: "opp-9", accountCustNum: "1001" }), "Follow-up");
  assert.equal(todayItemTitle({ opportunityId: "null", accountCustNum: "undefined" }), "Follow-up");
  assert.equal(
    todayItemTitle({
      opportunityId: "opp-9",
      accountCustNum: "1001",
      accountName: "Acme HVAC",
      opportunityName: "Compressor quote",
      contactName: "Pat Lee",
    }),
    "Acme HVAC"
  );

  const labels = todaySalespersonLabels({
    accountName: "Acme HVAC",
    contactName: "Pat Lee",
    phone: "4045550100",
    nextAction: "Call buyer about the quote",
    opportunityName: "Compressor quote",
    followUpAt: "2026-09-18T15:00:00.000Z",
    opportunityId: "15f130a1-65a2-45c3-8368-7c6f2acca868",
    accountCustNum: "1001",
  });
  assert.equal(labels.customer, "Acme HVAC");
  assert.equal(labels.contact, "Pat Lee");
  assert.equal(labels.phone, "(404) 555-0100");
  assert.equal(labels.reason, "Call buyer about the quote");
  assert.equal(labels.opportunity, "Compressor quote");
  assert.match(labels.dueLabel, /Sep 18|Today/);
  assert.match(labels.dueLabel, /11:00/);
  assert.equal(labels.title, "Acme HVAC");
  assert.doesNotMatch(labels.title, /15f130a1|1001|opp-/i);
});

test("Today parser prefers book names and keeps IDs off the title", function () {
  const named = parseCrmFieldFollowUp({
    id: "15f130a1-65a2-45c3-8368-7c6f2acca868",
    kind: "next_action",
    opportunityId: "15f130a1-65a2-45c3-8368-7c6f2acca868",
    accountCustNum: "1001",
    accountName: "York Branch",
    opportunityName: "RTU replacement",
    contactName: "Lee Ortiz",
    phone: "555-0199",
    next_action: "Walk the roof",
    follow_up_at: "2026-09-18T19:30:00.000Z",
  });
  assert.ok(named);
  assert.equal(named.title, "York Branch");
  assert.equal(named.accountName, "York Branch");
  assert.equal(named.opportunityName, "RTU replacement");
  assert.equal(named.contactName, "Lee Ortiz");
  assert.equal(named.nextAction, "Walk the roof");
  assert.doesNotMatch(named.title, /15f130a1|1001/);

  const idsOnly = parseCrmFieldFollowUp({
    id: "opp-next:9",
    kind: "opportunity",
    opportunityId: "opp-9",
    accountCustNum: "1001",
    follow_up_at: "2026-09-18",
  });
  assert.ok(idsOnly);
  assert.equal(idsOnly.title, "Follow-up");
  assert.equal(idsOnly.accountName, "");
  assert.equal(idsOnly.opportunityName, "");

  const stamped = applyTodaySalespersonLabels(idsOnly, { accountName: "Acme", phone: "404-555-0100" });
  assert.equal(stamped.title, "Acme");
  assert.equal(stamped.phone, "(404) 555-0100");
});

test("Today card # is the warehouse account number, never a UUID or opp- id", function () {
  const uuid = "15f130a1-65a2-45c3-8368-7c6f2acca868";
  assert.equal(todayCardSecondaryId({ accountCustNum: "0000238" }), "0000238");
  assert.equal(todayCardSecondaryId({ accountCustNum: "1001" }), "1001");
  assert.equal(todayCardSecondaryId({ accountCustNum: "A-1001" }), "A-1001");
  assert.equal(todayCardSecondaryId({ accountId: uuid }), "");
  assert.equal(todayCardSecondaryId({ nteCustomerId: uuid }), "");
  assert.equal(todayCardSecondaryId({ accountCustNum: "opp-9" }), "");
  assert.equal(todayCardSecondaryId({ accountCustNum: "opp-next:9" }), "");
  assert.equal(todayCardSecondaryId({ accountCustNum: uuid, accountId: uuid }), "");
  assert.equal(
    todayCardSecondaryId({
      accountCustNum: uuid,
      accountId: uuid,
      nteCustomerId: "0000238",
    }),
    "0000238"
  );
  assert.equal(
    todayCardSecondaryId({
      accountCustNum: "0000238",
      accountId: uuid,
    }),
    "0000238"
  );
  assert.equal(todayCardSecondaryId({ accountCustNum: "undefined", accountId: uuid }), "");

  const parsed = parseCrmFieldFollowUp({
    id: "act-1",
    kind: "call",
    accountId: uuid,
    accountCustNum: "0000238",
    follow_up_at: "2026-09-18",
  });
  assert.ok(parsed);
  assert.equal(parsed.accountId, uuid);
  assert.equal(parsed.accountCustNum, "0000238");
  assert.equal(todayCardSecondaryId(parsed), "0000238");
  assert.doesNotMatch(todayCardSecondaryId(parsed), /15f130a1|opp-/i);
});

test("stampTodayAccountCustNum uses warehouse number, not a UUID accountId fallback", function () {
  const uuid = "15f130a1-65a2-45c3-8368-7c6f2acca868";
  assert.equal(
    stampTodayAccountCustNum({
      accountCustNum: uuid,
      accountId: uuid,
      nteCustomerId: uuid,
      informCustomerId: "0000238",
      accountNumber: "0000238",
    }),
    "0000238"
  );
  assert.equal(
    stampTodayAccountCustNum({
      accountCustNum: "",
      accountId: uuid,
      nteCustomerId: uuid,
    }),
    ""
  );
  assert.equal(
    stampTodayAccountCustNum({
      accountCustNum: "opp-9",
      accountId: uuid,
    }),
    ""
  );
  assert.equal(
    stampTodayAccountCustNum({
      accountCustNum: "1001",
      accountId: uuid,
    }),
    "1001"
  );
  assert.equal(
    stampTodayAccountCustNum({
      accountId: uuid,
      accountNumber: "A-1001",
    }),
    "A-1001"
  );
  assert.equal(
    stampTodayAccountCustNum({
      accountCustNum: uuid,
      accountId: uuid,
      informCustomerId: "",
      accountNumber: "",
    }),
    ""
  );
});

test("Due labels keep date-only stamps off a fake clock", function () {
  assert.equal(formatTodayDueLabel("2026-09-18", new Date("2026-09-18T16:00:00.000Z")), "Today");
  assert.match(formatTodayDueLabel("2026-09-17", new Date("2026-09-18T16:00:00.000Z")), /Sep 17/);
  assert.match(formatTodayDueLabel("2026-09-18T15:00:00.000Z", new Date("2026-09-18T16:00:00.000Z")), /Today/);
});

test("Today UI cards show salesperson fields and one-tap actions", function () {
  const card = readFileSync(join(here, "../../components/crm/CrmTodaySalespersonCard.tsx"), "utf8");
  const reschedule = readFileSync(join(here, "../../components/crm/CrmTodayRescheduleSlot.tsx"), "utf8");
  const field = readFileSync(join(here, "../../crm/today/CrmFieldClient.tsx"), "utf8");
  const desk = readFileSync(join(here, "../../crm/today/CrmTodayClient.tsx"), "utf8");
  const api = readFileSync(join(here, "../../api/crm/today/route.ts"), "utf8");
  const mvp = readFileSync(join(here, "activitiesMvp.ts"), "utf8");

  const actions = readFileSync(join(here, "../../components/crm/CrmFieldQuickActions.tsx"), "utf8");
  assert.match(card, /Customer/);
  assert.match(card, /Contact/);
  assert.match(card, /Phone/);
  assert.match(card, /Reason for follow-up/);
  assert.match(card, /Related opportunity/);
  assert.match(card, /CrmFieldQuickActions/);
  assert.match(card, /CrmVoiceNoteSlot/);
  assert.match(card, /CrmVisitOutcomeSlot/);
  assert.match(card, /data-account-id/);
  assert.match(card, /data-opportunity-id/);
  assert.match(card, /todayCardSecondaryId/);
  assert.doesNotMatch(card, /todayItemTitle/);
  assert.doesNotMatch(card, /Hermes/i);
  assert.match(actions, /Call/);
  assert.match(actions, /CrmTodayLogSlot/);
  assert.match(actions, /CrmTodayRescheduleSlot/);
  assert.match(actions, /Open/);

  assert.match(reschedule, /data-crm-slot="today-reschedule"/);
  assert.match(reschedule, /persistFieldSalesWrite/);
  assert.match(reschedule, /kind: "reschedule"/);
  assert.match(card, /CrmTodayCompleteSlot/);
  assert.doesNotMatch(reschedule, /commission/i);

  assert.match(field, /CrmTodaySalespersonCard/);
  assert.match(desk, /CrmTodaySalespersonCard/);
  assert.match(desk, /accountId: row\.accountId/);
  assert.doesNotMatch(desk, /accountId: row\.accountCustNum \|\| row\.accountId/);
  assert.match(api, /accountName: labels\.customer/);
  assert.match(api, /contactName: labels\.contact/);
  assert.match(api, /accountId: row\.accountId/);
  assert.doesNotMatch(api, /accountId: row\.accountCustNum/);
  assert.match(mvp, /stampTodaySalespersonLabels/);
  assert.match(mvp, /stampTodayAccountCustNum/);
  assert.match(mvp, /listCrmOpportunityTodayLabels/);
  assert.match(mvp, /loadCrmContacts/);
  assert.doesNotMatch(mvp, /accountCustNum: row\.accountCustNum \|\| accountId/);
  assert.doesNotMatch(mvp, /ALTER TABLE/);
  assert.doesNotMatch(mvp, /Hermes/i);
});
