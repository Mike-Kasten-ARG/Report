#!/usr/bin/env node
/**
 * Deterministic Vendor 360 brief check (no tenant DB).
 * Confirms the rules composer stays grounded and does not lecture about sync gaps.
 *
 * Run: npx tsx scripts/vendor-360-brief.mjs
 */
import { dirname, join } from "path";
import { fileURLToPath, pathToFileURL } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
  const mod = await import(pathToFileURL(join(root, "app/lib/mikes360/vendorBrief.ts")).href);
  const hrefs = {
    scorecard: "/executive-scorecards/vendor?vendor=ACME",
    openPos: "/purchasing-dash/open-pos?vendor=ACME",
    receipts: "/purchasing-dash/receipts?vendor=ACME",
    lateInbound: "/purchasing-dash/late-inbound?vendor=ACME",
    ap: "/ar-ap-dash/ap-open?vendor=ACME",
    apOverdue: "/ar-ap-dash/ap-open?vendor=ACME&overdue=1",
  };
  const snap = {
    name: "Acme Supply",
    vendor: "ACME",
    score: 41.2,
    rank: 88,
    peers: 120,
    letter: "D",
    ytd: 120000,
    lytd: 150000,
    growthPct: -20,
    gp: 18000,
    gpPct: 15,
    fillPct: 78,
    returnPct: 12,
    openPoCount: 6,
    openPoValue: 44000,
    receiptsYtd: 90000,
    receiptsYtdCount: 18,
    lateCount: 3,
    lateValue: 12000,
    overdueOpens: 2,
    apBalance: 25000,
    apOverdue: 8000,
    apOverduePct: 32,
    apInvoices: 9,
    agedAp: 4000,
    hurt: ["Fill — 78.0 percentile"],
    help: [],
    hrefs: hrefs,
  };
  const brief = mod.buildVendor360Brief(snap);
  const blob = JSON.stringify(brief).toLowerCase();
  const reasons = [];
  if (!brief.health) reasons.push("missing health");
  if (!brief.headline) reasons.push("missing headline");
  if (!Array.isArray(brief.drivers) || brief.drivers.length < 2 || brief.drivers.length > 4) {
    reasons.push("drivers should be 2-4, got " + (brief.drivers && brief.drivers.length));
  }
  if (!Array.isArray(brief.actions) || brief.actions.length !== 3) {
    reasons.push("actions should be 3, got " + (brief.actions && brief.actions.length));
  }
  if (!Array.isArray(brief.followUps) || brief.followUps.length < 3) reasons.push("missing follow-ups");
  if (!brief.risks || !brief.risks.length) reasons.push("expected risks for a strained vendor");
  if (/sync gap|extract freshness|missing warehouse/.test(blob)) reasons.push("sync-gap lecture leaked");
  if (brief.headline.indexOf("41.2") < 0 && JSON.stringify(brief.risks).indexOf("41.2") < 0) {
    reasons.push("score 41.2 should appear in headline or risks");
  }
  const follow = brief.followUps.map(function (row) { return row.question; }).join(" ");
  if (follow.indexOf("ACME") < 0) reasons.push("follow-ups should be vendor-scoped");

  if (reasons.length) {
    console.log("Vendor 360 brief check: FAIL");
    for (let i = 0; i < reasons.length; i++) console.log("  - " + reasons[i]);
    process.exit(1);
  }
  console.log("Vendor 360 brief check: PASS (" + brief.health + ", " + brief.drivers.length + " drivers, " + brief.risks.length + " risks)");
}

main().catch(function (e) {
  console.error(e);
  process.exit(1);
});
