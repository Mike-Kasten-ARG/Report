import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CRM_PREP_ACCOUNT_CHIP_LABEL,
  CRM_PREP_ACCOUNT_GUIDANCE,
  CRM_PREP_ACCOUNT_QUESTION,
  CRM_PREP_ACCOUNT_ROUTER,
  displayCrmPrepAccountPrompt,
  formatAccountTalkTrack,
  isAccountTalkTrackActivityKind,
  isPrepAccountQuestion,
  type AccountTalkTrackInput,
} from "./accountTalkTrack";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function wordCount(value: string): number {
  const parts = String(value || "")
    .trim()
    .split(/\s+/);
  if (parts.length === 1 && !parts[0]) return 0;
  return parts.length;
}

const COMMISSION_RE = /commission|SPIF|payout|gp\s*%|gpPct|gp_pct|gp2/i;
const FORBIDDEN_RE = /Hermes|B2B|\bPTP\b|promise-to-pay|aging bucket|NTE_/i;

function happyInput(): AccountTalkTrackInput {
  return {
    accountId: "A1",
    accountLabel: "Acme Electric",
    variance: {
      direction: "down",
      ytd: 120000,
      lytd: 150000,
      delta: -30000,
      pct: -20,
      currentKind: "YTD",
      driver: "WIRE",
      driverDelta: -18000,
    },
    openOpps: [
      { name: "Pump retrofit", stage: "Quote", amount: 18000 },
      { name: "Service agreement", stage: "Lead", amount: 4200 },
    ],
    lastActivities: [
      {
        kind: "call",
        takeaway: "Left voicemail; they want a price by Friday",
        at: "2026-09-17T15:00:00.000Z",
      },
    ],
  };
}

test("full happy path hits every talk-track beat without inventing numbers", function () {
  const track = formatAccountTalkTrack(happyInput());
  assert.equal(track.opener, "Prep Acme Electric (A1).");
  assert.equal(track.varianceFlash, "YTD $120K vs prior $150K, down -$30K (-20%). Driver: WIRE -$18K.");
  assert.equal(track.openOpps, "Open: Pump retrofit (Quote, $18K); Service agreement (Lead, $4.2K).");
  assert.equal(track.lastNote, "Last call: Left voicemail; they want a price by Friday.");
  assert.equal(track.ask, "Ask for the next step on Pump retrofit.");
  assert.deepEqual(track.missing, []);
  assert.ok(track.prose.indexOf(track.opener) === 0);
  assert.ok(track.prose.indexOf(track.varianceFlash) >= 0);
  assert.ok(track.prose.indexOf(track.openOpps) >= 0);
  assert.ok(track.prose.indexOf(track.lastNote) >= 0);
  assert.ok(track.prose.indexOf(track.ask) >= 0);
  assert.ok(wordCount(track.prose) > 0);
  assert.ok(wordCount(track.prose) < 120, "prose was " + wordCount(track.prose) + " words");
  assert.ok(track.prose.indexOf("$120K") >= 0);
  assert.ok(track.prose.indexOf("$150K") >= 0);
  assert.ok(track.prose.indexOf("WIRE") >= 0);
  assert.doesNotMatch(track.prose, /\$999|\$1,000,000|made-up/i);
});

test("missing variance skips the flash and lists variance", function () {
  const input = happyInput();
  delete input.variance;
  const track = formatAccountTalkTrack(input);
  assert.equal(track.varianceFlash, "");
  assert.deepEqual(track.missing, ["variance"]);
  assert.equal(track.opener, "Prep Acme Electric (A1).");
  assert.ok(track.openOpps);
  assert.ok(track.lastNote);
  assert.ok(track.ask);
  assert.ok(track.prose.indexOf("YTD") < 0);
  assert.ok(track.prose.indexOf("vs prior") < 0);
  assert.ok(track.prose.indexOf(track.openOpps) >= 0);
});

test("missing opps skips the open list and lists openOpps", function () {
  const input = happyInput();
  delete input.openOpps;
  const track = formatAccountTalkTrack(input);
  assert.equal(track.openOpps, "");
  assert.deepEqual(track.missing, ["openOpps"]);
  assert.ok(track.varianceFlash.indexOf("YTD $120K") === 0);
  assert.ok(track.prose.indexOf("Pump retrofit") < 0);
  assert.equal(track.ask, "Ask what changed on WIRE.");
});

test("missing notes skips lastNote and lists lastNote", function () {
  const input = happyInput();
  delete input.lastActivities;
  const track = formatAccountTalkTrack(input);
  assert.equal(track.lastNote, "");
  assert.deepEqual(track.missing, ["lastNote"]);
  assert.ok(track.prose.indexOf("Last ") < 0);
  assert.ok(track.varianceFlash);
  assert.ok(track.openOpps);
});

test("empty everything leaves beats blank and does not invent numbers", function () {
  const track = formatAccountTalkTrack({});
  assert.equal(track.opener, "");
  assert.equal(track.varianceFlash, "");
  assert.equal(track.openOpps, "");
  assert.equal(track.lastNote, "");
  assert.equal(track.ask, "");
  assert.equal(track.prose, "");
  assert.deepEqual(track.missing, ["account", "variance", "openOpps", "lastNote", "ask"]);
  assert.doesNotMatch(JSON.stringify(track), /\$\d/);
  assert.equal(formatAccountTalkTrack(null).prose, "");
  assert.equal(formatAccountTalkTrack().prose, "");
});

test("formatted payload and source stay off pay metrics and sibling products", function () {
  const track = formatAccountTalkTrack(happyInput());
  const blob = JSON.stringify(track);
  assert.doesNotMatch(blob, COMMISSION_RE);
  assert.doesNotMatch(blob, FORBIDDEN_RE);
  const src = read("app/lib/crm/accountTalkTrack.ts")
    .replace(CRM_PREP_ACCOUNT_QUESTION, "")
    .replace(CRM_PREP_ACCOUNT_GUIDANCE, "");
  assert.doesNotMatch(src, COMMISSION_RE);
  assert.doesNotMatch(src, /ALTER\s+TABLE|ADD\s+COLUMN/i);
  assert.doesNotMatch(src, /collections|aging|promise-to-pay|\bPTP\b/i);
  assert.doesNotMatch(src, /Hermes/i);
  assert.match(src, /formatAccountTalkTrack/);
});

test("prep-account chip constants exist and router matches expected phrases", function () {
  assert.equal(CRM_PREP_ACCOUNT_CHIP_LABEL, "Prep this account");
  assert.equal(typeof CRM_PREP_ACCOUNT_QUESTION, "string");
  assert.match(CRM_PREP_ACCOUNT_QUESTION, /no commissions/i);
  assert.ok(CRM_PREP_ACCOUNT_QUESTION.indexOf("one-line opener") >= 0);
  assert.ok(CRM_PREP_ACCOUNT_QUESTION.indexOf("variance flash") >= 0);
  assert.ok(CRM_PREP_ACCOUNT_QUESTION.indexOf("~120 words") >= 0);
  assert.ok(CRM_PREP_ACCOUNT_QUESTION.indexOf(CRM_PREP_ACCOUNT_GUIDANCE) >= 0);
  assert.ok(CRM_PREP_ACCOUNT_GUIDANCE.indexOf("If a section has no data, say so and skip it.") >= 0);
  assert.ok(CRM_PREP_ACCOUNT_ROUTER instanceof RegExp);
  assert.equal(isPrepAccountQuestion(CRM_PREP_ACCOUNT_CHIP_LABEL), true);
  assert.equal(isPrepAccountQuestion(CRM_PREP_ACCOUNT_QUESTION), true);
  assert.equal(isPrepAccountQuestion("talk-track for Acme"), true);
  assert.equal(isPrepAccountQuestion("talk track please"), true);
  assert.equal(isPrepAccountQuestion("call prep"), true);
  assert.equal(isPrepAccountQuestion("What quotes are open?"), false);
  assert.equal(isPrepAccountQuestion("prepare a quote for this account"), false);
  assert.equal(isPrepAccountQuestion("prepay this invoice"), false);
  assert.equal(isPrepAccountQuestion("prep inventory"), false);
  assert.equal(isPrepAccountQuestion("prep"), false);
  assert.equal(isPrepAccountQuestion("Prep this meeting"), false);
  assert.equal(isPrepAccountQuestion("prep me for this meeting"), false);
  assert.equal(isPrepAccountQuestion(""), false);
  assert.doesNotMatch(String(CRM_PREP_ACCOUNT_ROUTER), /^\/prep\|/);
  assert.equal(displayCrmPrepAccountPrompt(CRM_PREP_ACCOUNT_QUESTION), CRM_PREP_ACCOUNT_CHIP_LABEL);
  assert.equal(displayCrmPrepAccountPrompt("What quotes are open?"), "What quotes are open?");
  assert.equal(isAccountTalkTrackActivityKind("call"), true);
  assert.equal(isAccountTalkTrackActivityKind("letter"), false);
});

test("unknown activity kinds are skipped so only call email note land", function () {
  const track = formatAccountTalkTrack({
    accountLabel: "Acme",
    lastActivities: [
      { kind: "letter", takeaway: "Sent a dunning packet", at: "2026-09-18T12:00:00.000Z" },
      { kind: "call", takeaway: "Confirmed the quote window", at: "2026-09-17T12:00:00.000Z" },
    ],
  });
  assert.equal(track.lastNote, "Last call: Confirmed the quote window.");
  assert.ok(track.prose.indexOf("dunning") < 0);
});

test("nullable YTD/LYTD numbers stay narrowed so next build typecheck stays green", function () {
  const src = read("app/lib/crm/accountTalkTrack.ts");
  assert.match(src, /const ytd = hasNumber\(variance\.ytd\) \? variance\.ytd : null/);
  assert.match(src, /directionFromDelta\(ytd - lytd\)/);
  assert.doesNotMatch(src, /const hasYtd = hasNumber\(variance\.ytd\)/);
  assert.doesNotMatch(src, /variance\.ytd - variance\.lytd/);
  const track = formatAccountTalkTrack({
    accountLabel: "Acme",
    variance: {
      ytd: 120000,
      lytd: 150000,
      delta: null,
      pct: undefined,
      direction: null,
    },
  });
  assert.equal(track.varianceFlash, "YTD $120K vs prior $150K, down.");
  assert.equal(track.ask, "Ask what is driving the YTD drop vs prior.");
  assert.ok(track.prose.indexOf("$120K") >= 0);
  assert.ok(track.prose.indexOf("$0") < 0);
});

test("absent amounts and drivers are skipped, never zero-filled", function () {
  const track = formatAccountTalkTrack({
    accountLabel: "Acme",
    variance: { direction: "up", currentKind: "YTD" },
    openOpps: [{ name: "Pump retrofit", stage: "Quote" }],
    lastNotes: [{ kind: "email", body: "Sent the revised quote.\nMore detail." }],
  });
  assert.equal(track.varianceFlash, "YTD is up vs prior.");
  assert.equal(track.openOpps, "Open: Pump retrofit (Quote).");
  assert.equal(track.lastNote, "Last email: Sent the revised quote.");
  assert.ok(track.prose.indexOf("$0") < 0);
  assert.ok(track.prose.indexOf("Driver:") < 0);
  assert.equal(track.ask, "Ask for the next step on Pump retrofit.");
  assert.deepEqual(track.missing, []);
});
