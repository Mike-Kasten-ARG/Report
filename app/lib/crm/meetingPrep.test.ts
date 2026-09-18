import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CRM_PREP_MEETING_CHIP_LABEL, CRM_PREP_MEETING_QUESTION, formatMeetingBrief } from "./meetingBrief";
import {
  buildMeetingPrepContext,
  isCrmMeetingPrepQuestion,
  meetingPrepSourceNote,
  pickMeetingBuySignal,
  quotesToBuySignal,
  sanitizeMeetingPrepContext,
  varianceToBuySignal,
} from "./meetingPrep";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("converted quotes win the buy signal over YTD invoices", function () {
  const quotes = quotesToBuySignal([
    { quoteNumber: "Q-OLD", status: "converted", amount: 10, convertedEntryDate: "2026-01-01", soOrderNum: "" },
    { quoteNumber: "Q-NEW", status: "converted", amount: 4400, convertedEntryDate: "2026-09-12", soOrderNum: "SO-9" },
    { quoteNumber: "Q-OPEN", status: "open", amount: 99, createdAt: "2026-09-18" },
  ]);
  assert.ok(quotes);
  assert.equal(quotes.label, "Q-NEW");
  assert.equal(quotes.kind, "booked_so");
  assert.equal(quotes.soOrderNum, "SO-9");
  assert.equal(quotes.amount, 4400);
  const ytd = varianceToBuySignal({ ytd: 1040000, driver: "APELIO" });
  const picked = pickMeetingBuySignal({ quotes: quotes, variance: ytd });
  assert.equal(picked && picked.label, "Q-NEW");
  assert.equal(quotesToBuySignal([{ quoteNumber: "Q1", status: "open", amount: 5 }]), null);
});

test("variance YTD buy signal needs a real purchase mix", function () {
  assert.equal(varianceToBuySignal({ ytd: 0, invoices: 0 }), null);
  const ytd = varianceToBuySignal({ ytd: 220000, invoices: 9, driver: "CH" });
  assert.ok(ytd);
  assert.equal(ytd.kind, "ytd_invoices");
  assert.equal(ytd.amount, 220000);
  assert.equal(ytd.product, "CH");
});

test("account salesman stays on the payload and out of Brief prose", function () {
  const context = buildMeetingPrepContext({
    accountId: "0000238",
    account: { name: "NET POWER ELECTRIC CORP", informCustomerId: "0000238" },
    salesman: "Dana Miles",
    lastTouchAt: "2026-09-10T16:00:00.000Z",
    sources: { buy: "empty", variance: "empty", opportunities: "empty", activities: "empty" },
  });
  assert.equal(context.salesman, "Dana Miles");
  assert.match(context.brief.lastTouch, /Sep 10/);
  assert.doesNotMatch(context.text, /Dana Miles/);
});

test("meeting prep context remounts Brief and fail-soft source note", function () {
  const context = buildMeetingPrepContext({
    accountId: "0000238",
    account: { name: "NET POWER ELECTRIC CORP", informCustomerId: "0000238", nteCustomerId: "0000238" },
    buy: { kind: "converted_quote", label: "Q057475", amount: 18000, at: "2026-09-12" },
    variance: { direction: "down", ytd: 1040000, lytd: 2130000, delta: -1090000, pct: -51.2, currentKind: "YTD" },
    openOpps: [{ name: "Panel upgrade", stage: "Quote", amount: 18000 }],
    lastActivities: [{ kind: "call", takeaway: "Asked about APELIO availability", at: "2026-09-17T12:00:00.000Z" }],
    sources: { buy: "ok", variance: "ok", opportunities: "ok", activities: "ok" },
  });
  assert.deepEqual(context.brief, formatMeetingBrief(context.input));
  assert.equal(context.accountName, "NET POWER ELECTRIC CORP");
  assert.match(context.text, /Q057475/);
  assert.equal(context.sourceNote, "");
  assert.match(context.hrefs.meetingPrep, /meeting-prep/);
  assert.equal(
    meetingPrepSourceNote({ buy: "error", variance: "empty", opportunities: "ok", activities: "empty" }),
    "Recent buy unavailable · No variance · No last touch. Those lines are skipped."
  );
});

test("sanitize remounts Brief and drops Collections leak copy", function () {
  const dirty = {
    accountId: "0000238",
    accountName: "NET POWER",
    input: {
      accountId: "0000238",
      accountName: "NET POWER",
      buy: { kind: "ytd_invoices", amount: 10, invoices: 1 },
      lastActivities: [
        { kind: "note", takeaway: "Collection letter sent", at: "2026-09-18T12:00:00.000Z" },
        { kind: "email", takeaway: "Sent the revised quote", at: "2026-09-17T12:00:00.000Z" },
      ],
    },
    sources: { buy: "ok", variance: "empty", opportunities: "empty", activities: "ok" },
  };
  const clean = sanitizeMeetingPrepContext(dirty);
  assert.ok(clean);
  assert.match(clean.brief.lastTouch, /Sent the revised quote/);
  assert.doesNotMatch(JSON.stringify(clean), /Collection letter/i);
  assert.equal(isCrmMeetingPrepQuestion(CRM_PREP_MEETING_QUESTION), true);
  assert.equal(CRM_PREP_MEETING_CHIP_LABEL, "Prep this meeting");
});

test("meeting prep wiring stays on CRM reads and does not ALTER NTE", function () {
  const src =
    read("app/lib/crm/meetingPrep.ts") +
    read("app/lib/crm/meetingPrepLoad.ts") +
    read("app/api/crm/accounts/[id]/meeting-prep/route.ts") +
    read("app/components/crm/MeetingPrepDrawer.tsx") +
    read("app/components/crm/PrepThisMeetingButton.tsx") +
    read("app/crm/accounts/[id]/page.tsx") +
    read("app/crm/today/CrmFieldClient.tsx");
  assert.match(src, /formatMeetingBrief/);
  assert.match(src, /loadCrmAccountPrep/);
  assert.match(src, /listCrmQuotes/);
  assert.match(src, /PrepThisMeetingButton/);
  assert.match(src, /demoJson/);
  assert.doesNotMatch(src, /ALTER TABLE/);
  assert.doesNotMatch(src, /ADD COLUMN/);
  assert.doesNotMatch(src, /Hermes/i);
  assert.doesNotMatch(src, /Collections chrome|aging bucket|promise-to-pay/i);
  const brief = read("app/lib/crm/meetingBrief.ts");
  assert.match(brief, /No commissions/);
  assert.match(brief, /namedAccountFromPrepMeetingQuestion/);
  assert.doesNotMatch(brief, /ALTER TABLE|ADD COLUMN/);
  const resolve = read("app/lib/crm/accountPrepLoad.ts") + read("app/lib/crm/accountPrep.ts");
  assert.match(resolve, /pickAccountByDemoOverlayName/);
  assert.match(resolve, /sessionDemoEnabled/);
  assert.match(resolve, /pickResolvedCrmPrepAccount/);
  const askRun = read("app/lib/ask/run.ts");
  assert.match(askRun, /applyDemoOverlay/);
  assert.match(askRun, /polishAskAnswer/);
  assert.doesNotMatch(askRun, /yourcrm\.com/);
  const askTools = read("app/lib/crm/askTools.ts");
  assert.match(askTools, /nteCustomerId: context\.nteCustomerId/);
  assert.match(askTools, /informCustomerId: context\.informCustomerId/);
  const display = read("app/lib/ask/display.ts");
  assert.match(display, /yourcrm\.com/);
  assert.match(display, /stripAskMarkdownBold/);
});
