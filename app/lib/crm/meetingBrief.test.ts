import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_PREP_MEETING_CHIP_LABEL,
  CRM_PREP_MEETING_GUIDANCE,
  CRM_PREP_MEETING_QUESTION,
  CRM_PREP_MEETING_ROUTER,
  displayCrmPrepMeetingPrompt,
  formatMeetingBrief,
  isPrepMeetingQuestion,
  namedAccountFromPrepMeetingQuestion,
  type MeetingBriefInput,
} from "./meetingBrief";
import { isPrepAccountQuestion } from "./accountTalkTrack";

function happyInput(): MeetingBriefInput {
  return {
    accountId: "0000238",
    accountName: "NET POWER ELECTRIC CORP",
    creditHold: false,
    opportunityName: "Panel upgrade",
    followUpAt: "2026-09-18",
    buy: {
      kind: "converted_quote",
      label: "Q057475",
      amount: 18000,
      at: "2026-09-12",
      soOrderNum: "361064",
    },
    variance: {
      direction: "down",
      ytd: 1040000,
      lytd: 2130000,
      delta: -1090000,
      pct: -51.2,
      currentKind: "YTD",
      driver: "APELIO",
      driverDelta: -706000,
    },
    openOpps: [{ name: "Panel upgrade", stage: "Quote", amount: 18000 }],
    lastActivities: [{ kind: "call", takeaway: "Asked about APELIO availability", at: "2026-09-17T12:00:00.000Z" }],
  };
}

test("meeting Brief happy path glues buy, variance, opps, and last touch", function () {
  const brief = formatMeetingBrief(happyInput());
  assert.match(brief.opener, /NET POWER ELECTRIC CORP/);
  assert.match(brief.opener, /Panel upgrade/);
  assert.match(brief.recentBuy, /Q057475/);
  assert.match(brief.recentBuy, /\$18K/);
  assert.match(brief.recentBuy, /361064/);
  assert.match(brief.varianceFlash, /YTD/);
  assert.match(brief.varianceFlash, /APELIO/);
  assert.match(brief.openOpps, /Panel upgrade/);
  assert.match(brief.lastTouch, /Asked about APELIO/);
  assert.match(brief.lastTouch, /Sep 17/);
  assert.match(brief.ask, /Panel upgrade/);
  assert.ok(brief.text.indexOf("Q057475") >= 0);
  assert.deepEqual(brief.missing, []);
  assert.doesNotMatch(brief.text, /commission/i);
  assert.ok(brief.text.split(/\s+/).length <= 150);
});

test("meeting Brief fail-soft skips empty buy / variance / notes", function () {
  const brief = formatMeetingBrief({
    accountName: "Cedar Electric",
    openOpps: [{ name: "Lighting package", stage: "Lead", amount: 4200 }],
  });
  assert.match(brief.opener, /Cedar Electric/);
  assert.equal(brief.recentBuy, "");
  assert.equal(brief.varianceFlash, "");
  assert.match(brief.openOpps, /Lighting package/);
  assert.equal(brief.lastTouch, "");
  assert.ok(brief.missing.indexOf("buy") >= 0);
  assert.ok(brief.missing.indexOf("variance") >= 0);
  assert.ok(brief.missing.indexOf("lastTouch") >= 0);
  assert.doesNotMatch(brief.text, /Last buy|YTD|Last call/);
});

test("YTD invoice buy signal and credit-hold watch land in the Brief", function () {
  const brief = formatMeetingBrief({
    accountName: "Cedar Electric",
    creditHold: true,
    buy: { kind: "ytd_invoices", amount: 220000, invoices: 9, product: "CH" },
  });
  assert.match(brief.recentBuy, /YTD \$220K/);
  assert.match(brief.recentBuy, /9 invoices/);
  assert.match(brief.recentBuy, /CH/);
  assert.match(brief.text, /Credit hold/);
  assert.doesNotMatch(brief.text, /aging|PTP|collection letter/i);
});

test("last-touch date-only fallback does not invent a note", function () {
  const brief = formatMeetingBrief({
    accountName: "Cedar Electric",
    lastTouchAt: "2026-09-10T16:00:00.000Z",
  });
  assert.equal(brief.lastTouch, "Last touch Sep 10.");
  assert.match(brief.text, /Last touch Sep 10/);
  assert.doesNotMatch(brief.lastTouch, /Asked|Quoted|PTP/i);
});

test("empty input does not invent numbers", function () {
  const brief = formatMeetingBrief({});
  assert.equal(brief.opener, "");
  assert.equal(brief.recentBuy, "");
  assert.equal(brief.text, "");
  assert.ok(brief.missing.indexOf("account") >= 0);
  assert.ok(brief.missing.indexOf("buy") >= 0);
});

test("prep-meeting router matches meeting phrases and not account talk-track", function () {
  assert.equal(CRM_PREP_MEETING_CHIP_LABEL, "Prep this meeting");
  assert.match(CRM_PREP_MEETING_QUESTION, /no commissions/i);
  assert.match(CRM_PREP_MEETING_QUESTION, /60-second/);
  assert.ok(CRM_PREP_MEETING_QUESTION.indexOf(CRM_PREP_MEETING_GUIDANCE) >= 0);
  assert.ok(CRM_PREP_MEETING_ROUTER instanceof RegExp);
  assert.equal(isPrepMeetingQuestion(CRM_PREP_MEETING_CHIP_LABEL), true);
  assert.equal(isPrepMeetingQuestion(CRM_PREP_MEETING_QUESTION), true);
  assert.equal(isPrepMeetingQuestion("prep me for this meeting"), true);
  assert.equal(isPrepMeetingQuestion("meeting brief please"), true);
  assert.equal(isPrepMeetingQuestion("Prep this account"), false);
  assert.equal(isPrepMeetingQuestion("talk track"), false);
  assert.equal(isPrepMeetingQuestion("call prep"), false);
  assert.equal(isPrepMeetingQuestion("prep inventory"), false);
  assert.equal(isPrepMeetingQuestion("prep"), false);
  assert.equal(isPrepAccountQuestion("prep me for this meeting"), false);
  assert.equal(isPrepAccountQuestion("Prep this meeting"), false);
  assert.equal(isPrepAccountQuestion("Prep this account"), true);
  assert.equal(displayCrmPrepMeetingPrompt(CRM_PREP_MEETING_QUESTION), CRM_PREP_MEETING_CHIP_LABEL);
  assert.equal(displayCrmPrepMeetingPrompt("What quotes are open?"), "What quotes are open?");
  assert.equal(namedAccountFromPrepMeetingQuestion("prep this meeting Flint Works Co"), "Flint Works Co");
  assert.equal(namedAccountFromPrepMeetingQuestion("Prep this meeting. Flint Works Co"), "Flint Works Co");
  assert.equal(namedAccountFromPrepMeetingQuestion(CRM_PREP_MEETING_QUESTION), "");
  assert.equal(namedAccountFromPrepMeetingQuestion(CRM_PREP_MEETING_CHIP_LABEL), "");
});
