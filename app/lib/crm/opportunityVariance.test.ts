import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildCustomerVariancePayload,
  buildVarianceSoftness,
  customerVariancePeriod,
} from "../mikes360/customerVariance";
import {
  CRM_OPP_VARIANCE_ID_LIMIT,
  buildOpportunityVarianceSoftness,
  countSoftAccounts,
  formatSoftnessMoney,
  formatSoftnessPct,
  parseOpportunityVarianceIds,
  softnessHeadline,
  softnessReason,
  uniqueOpportunityCustomerIds,
} from "./opportunityVariance";
import { crmOpportunityVarianceApiHref } from "./opportunityRoutes";

const period = customerVariancePeriod(2026, null, new Date("2026-09-18T16:00:00Z"));

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("unique opportunity customer ids stay capped and first-seen", function () {
  const rows = [
    { nteCustomerId: "a" },
    { nteCustomerId: "b" },
    { nteCustomerId: "a" },
    { nteCustomerId: "" },
    { nteCustomerId: "c" },
  ];
  const sliced = uniqueOpportunityCustomerIds(rows, 2);
  assert.deepEqual(sliced.ids, ["a", "b"]);
  assert.equal(sliced.truncated, true);
  assert.equal(uniqueOpportunityCustomerIds(rows, 8).truncated, false);
  assert.equal(CRM_OPP_VARIANCE_ID_LIMIT, 40);
  assert.deepEqual(parseOpportunityVarianceIds("a, b, a, ,c"), ["a", "b", "c"]);
  assert.deepEqual(parseOpportunityVarianceIds(["x", "y"]), ["x", "y"]);
});

test("softness headline names Soft / Up / Flat from the same math as Account/360", function () {
  const down = buildVarianceSoftness({
    customer: "1001",
    customerName: "Acme",
    period: period,
    lines: [
      { productLine: "WIRE", ytd: 20, lytd: 100 },
      { productLine: "PIPE", ytd: 80, lytd: 50 },
    ],
  });
  assert.equal(down.direction, "down");
  assert.equal(down.delta, -50);
  assert.ok(down.topDownLine);
  assert.equal(down.topDownLine && down.topDownLine.label, "WIRE");
  assert.equal(down.linesDown, 1);

  const chip = buildOpportunityVarianceSoftness({
    nteCustomerId: "cust-1",
    customer: "1001",
    customerName: "Acme",
    status: "ok",
    softness: down,
  });
  assert.equal(chip.headline, "Soft " + formatSoftnessMoney(-50) + " · " + formatSoftnessPct(down.pct));
  assert.match(chip.reason, /WIRE/);
  assert.equal(chip.accountHref, "/crm/accounts/cust-1");
  assert.equal(chip.status, "ok");

  assert.equal(softnessHeadline({ status: "unlinked" }), "No invoice link");
  assert.equal(softnessHeadline({ status: "empty", currentKind: "YTD" }), "No YTD invoices");
  assert.equal(softnessHeadline({ status: "ok", direction: "flat", currentKind: "YTD" }), "Flat vs prior-year YTD");
  assert.equal(softnessHeadline({ status: "ok", direction: "up", delta: 4100, pct: 6 }), "Up +$4.1K · +6.0%");
  assert.match(softnessReason({ status: "unlinked" }), /Inform customer link/);
});

test("soft account counts ignore unlinked rows", function () {
  const counts = countSoftAccounts([
    buildOpportunityVarianceSoftness({ nteCustomerId: "1", status: "ok", softness: { ...emptySoft("down") } }),
    buildOpportunityVarianceSoftness({ nteCustomerId: "2", status: "ok", softness: { ...emptySoft("up") } }),
    buildOpportunityVarianceSoftness({ nteCustomerId: "3", status: "ok", softness: { ...emptySoft("flat") } }),
    buildOpportunityVarianceSoftness({ nteCustomerId: "4", status: "unlinked" }),
  ]);
  assert.deepEqual(counts, { soft: 1, up: 1, flat: 1, unlinked: 1 });
});

function emptySoft(direction: "up" | "down" | "flat") {
  const ytd = direction === "down" ? 50 : direction === "up" ? 150 : 100;
  return buildVarianceSoftness({
    customer: "x",
    period: period,
    lines: [{ productLine: "LINE", ytd: ytd, lytd: 100 }],
  });
}

test("pipeline variance stays on customer-360 helpers — not Invoice Dash or Hermes", function () {
  assert.equal(crmOpportunityVarianceApiHref(["a1"]), "/api/crm/opportunities/variance?ids=a1");
  const files = [
    "app/lib/crm/opportunityVariance.ts",
    "app/api/crm/opportunities/variance/route.ts",
    "app/components/crm/OpportunitySoftnessChip.tsx",
    "app/crm/opportunities/OpenOpportunitiesTable.tsx",
    "app/crm/opportunities/OpportunityPipeline.tsx",
    "app/crm/opportunities/[id]/page.tsx",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = read(files[i]);
    assert.equal(src.indexOf("invoiceDashVariance"), -1);
    assert.equal(src.indexOf("invoice/variance"), -1);
    assert.equal(src.indexOf("hermes-b2b"), -1);
    assert.equal(src.indexOf("ADD COLUMN"), -1);
    assert.doesNotMatch(src, /commission|SPIF|payout/i);
  }
  const varianceRoute = read("app/api/crm/opportunities/variance/route.ts");
  assert.match(varianceRoute, /scope:\s*gated\.scope/);
  assert.match(varianceRoute, /requireApiSessionTenant/);
  assert.doesNotMatch(varianceRoute, /companyTagFromSession/);
  assert.doesNotMatch(varianceRoute, /CRM_YB_COMPANY_TAG/);
  const payload = buildCustomerVariancePayload({
    customer: "1001",
    period: period,
    products: [{ product: "SKU-1", productLine: "WIRE", ytd: 10, lytd: 40 }],
  });
  assert.equal(payload.customerTotal.direction, "down");
});
