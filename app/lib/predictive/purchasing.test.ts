import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { NO_RECEIPT_DATA_LOADED, receiptFeedFlagLoaded } from "../receiptFeed";
import { predictSupplierReliability, type PurchasingPredictBundle } from "./purchasing";
import type { PredictContext } from "./types";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function predictCtx(): PredictContext {
  return {
    request: new Request("http://predict.local/"),
    companyTag: "yb",
    year: "2026",
    month: "11",
    salesman: "all",
    branch: "all",
    productLine: "all",
    priceGroup: "all",
  };
}

function riskyVendor() {
  return {
    vendor: "BRK ELECTRONICS - BRK / AD",
    openCount: 10,
    overdueOpens: 5,
    pctComplete: 0.7,
    completeCount: 20,
    lineCount: 30,
    avgLeadDays: 12,
  };
}

function bundle(over: Partial<PurchasingPredictBundle> = {}): PurchasingPredictBundle {
  const vendor = riskyVendor();
  return Object.assign(
    {
      late: { rows: [], todos: [] },
      vendors: { rows: [vendor], receiptFeedLoaded: true },
      fillByVendor: { "brk electronics - brk / ad": 0.72 },
      onTimeByVendor: { "brk electronics - brk / ad": 0.6 },
      leadByVendor: {},
      receiptFeedLoaded: true,
    },
    over
  ) as PurchasingPredictBundle;
}

function forecasts(items: { forecast?: string }[]) {
  return items.map(function (row) {
    return String(row.forecast || "");
  }).join("\n");
}

test("unknown receiptFeedLoaded is not loaded", function () {
  assert.equal(receiptFeedFlagLoaded(undefined), false);
  assert.equal(receiptFeedFlagLoaded(null), false);
  assert.equal(receiptFeedFlagLoaded(false), false);
  assert.equal(receiptFeedFlagLoaded(true), true);
});

test("Morning Brief supplier reliability stays empty when vendors payload is omitted", function () {
  const ctx = predictCtx();
  const noVendors = bundle({
    vendors: null as unknown as PurchasingPredictBundle["vendors"],
    receiptFeedLoaded: undefined,
    fillByVendor: {},
    onTimeByVendor: {},
  });
  const unknown = predictSupplierReliability(ctx, noVendors);
  const unknownText = forecasts(unknown);
  assert.equal(unknown.length, 1);
  assert.equal(unknown[0].insufficientData, true);
  assert.match(unknown[0].title, new RegExp(NO_RECEIPT_DATA_LOADED, "i"));
  assert.equal(unknown[0].drivers[0], NO_RECEIPT_DATA_LOADED);
  assert.match(unknownText, /cannot be established until the receipt feed lands/);
  assert.doesNotMatch(unknownText, /looks unreliable on inbound timing\/fill/);
  assert.doesNotMatch(unknownText, /BRK ELECTRONICS/);

  const omittedFlag = predictSupplierReliability(
    ctx,
    bundle({
      vendors: { rows: [riskyVendor()], receiptFeedLoaded: undefined } as PurchasingPredictBundle["vendors"],
      receiptFeedLoaded: undefined,
    })
  );
  assert.doesNotMatch(forecasts(omittedFlag), /looks unreliable on inbound timing\/fill/);
  assert.equal(omittedFlag[0].insufficientData, true);

  const explicitFalse = predictSupplierReliability(
    ctx,
    bundle({
      vendors: { rows: [riskyVendor()], receiptFeedLoaded: false } as PurchasingPredictBundle["vendors"],
      receiptFeedLoaded: false,
    })
  );
  assert.equal(explicitFalse.length, 1);
  assert.doesNotMatch(forecasts(explicitFalse), /looks unreliable on inbound timing\/fill/);
  assert.match(forecasts(explicitFalse), /cannot be established until the receipt feed lands/);
});

test("supplier reliability still scores vendors when this tenant's receipt feed is loaded", function () {
  const items = predictSupplierReliability(predictCtx(), bundle({ receiptFeedLoaded: true }));
  assert.match(forecasts(items), /BRK ELECTRONICS - BRK \/ AD looks unreliable on inbound timing\/fill/);
  assert.equal(items[0].insufficientData, false);
});

test("loadPurchasingPredictBundle fails closed when vendors payload is missing", function () {
  const src = readFileSync(join(root, "app/lib/predictive/purchasing.ts"), "utf8");
  assert.match(src, /receiptFeedFlagLoaded\(vendors && vendors\.receiptFeedLoaded\)/);
  assert.match(src, /receiptFeedFlagLoaded\(bundle\.receiptFeedLoaded\)/);
  assert.match(src, /if \(!receiptFeedLoaded\) \{[\s\S]*?return limitPredictions\(out\);/);
  assert.doesNotMatch(src, /!\(vendors && vendors\.receiptFeedLoaded === false\)/);
  assert.doesNotMatch(src, /bundle\.receiptFeedLoaded !== false/);
});
