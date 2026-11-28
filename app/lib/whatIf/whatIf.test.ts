import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyWhatIf, scaleGp, scaleMoney, sliceFromBook } from "./apply";
import type { WhatIfScales } from "./loadScales";
import {
  restateBackorders,
  restateDrilldown,
  restateOpenOrders,
  restateQuoteCustomers,
  restateQuotes,
  restateApOpen,
  restateApPaid,
  restateArOpen,
  restateArPaid,
  restateInventoryGmroi,
  restateInventoryOverview,
  restateInventoryShorts,
  restateInventoryValue,
  restateOpsBackorders,
  restateOpsCycleTimes,
  restateOpsOverview,
  restateOpsWarehouse,
  restateOpsWriters,
  restatePurchasingLate,
  restatePurchasingOpenPos,
  restatePurchasingOverview,
  restatePurchasingReceipts,
  restatePurchasingVendors,
  restateGlCashFlow,
  restateGlOverview,
  restateGlRatios,
  restateGlStatement,
  restateReturnsCustomers,
  restateReturnsLines,
  restateReturnsOverview,
  restateReturnsProducts,
} from "./restate";
import {
  describeWhatIf,
  encodeWhatIf,
  parseWhatIfParam,
  parseWhatIfQuestion,
  whatIfWindowLabel,
} from "./scenario";
import {
  destForApQuestion,
  destForArQuestion,
  destForGlQuestion,
  destForInvoiceQuestion,
  destForInventoryQuestion,
  destForOpenOrderQuestion,
  destForOperationsQuestion,
  destForPurchasingQuestion,
  destForReturnsQuestion,
} from "./promptCatalog";
import { finishMoney } from "../glStatement";
import { suggestAskTools } from "../askEval";

function fakeScales(question: string, sales = 100000, gp = 20000): WhatIfScales {
  const scenario = parseWhatIfQuestion(question)!;
  const slice = sliceFromBook(sales, gp, scenario);
  return { scenario: scenario, window: slice, ytd: slice, lytd: slice, mtd: slice, prior: slice };
}

function read(rel: string) {
  return readFileSync(rel, "utf8");
}

test("five extra points of gross profit, with cost held, raises merchandise sales", function () {
  const scenario = parseWhatIfQuestion("What if my GP was 5 points higher, how would it impact sales?");
  assert.ok(scenario);
  assert.equal(scenario.kind, "gp-points");
  assert.equal(scenario.amount, 5);
  assert.equal(scenario.hold, "cost");
  assert.equal(encodeWhatIf(scenario), "gp-points:5:cost");
  assert.deepEqual(parseWhatIfParam(encodeWhatIf(scenario)), scenario);

  const next = applyWhatIf(1000000, 280000, scenario);
  assert.equal(next.cost, 720000);
  assert.equal(next.sales, 1074626.87);
  assert.equal(next.gp, 354626.87);
  assert.equal(next.gpPct, 33);

  const told = describeWhatIf({
    scenario: scenario,
    windowLabel: whatIfWindowLabel(2026, 3),
    window: sliceFromBook(1000000, 280000, scenario),
    ytd: sliceFromBook(1000000, 280000, scenario),
  });
  assert.match(told.sentence, /March 2026/);
  assert.match(told.sentence, /\$1,074,627/);
  assert.match(told.sentence, /instead of \$1,000,000/);
  assert.match(told.sentence, /product cost stayed the same/);
});

test("holding sales still answers a gross-profit question without moving merchandise dollars", function () {
  const scenario = parseWhatIfQuestion("What if GP was 5 points higher and sales stayed the same?");
  assert.ok(scenario);
  assert.equal(scenario.hold, "sales");
  const next = applyWhatIf(1000000, 280000, scenario);
  assert.equal(next.sales, 1000000);
  assert.equal(next.gp, 330000);
  assert.equal(next.gpPct, 33);
});

test("plain questions for price, cost, volume, sales, and a target margin", function () {
  const price = parseWhatIfQuestion("What if prices were 3% higher?");
  assert.deepEqual(price, { kind: "price-pct", amount: 3, hold: "cost" });
  const priced = applyWhatIf(1000, 200, price!);
  assert.equal(priced.sales, 1030);
  assert.equal(priced.gp, 230);

  const cost = parseWhatIfQuestion("What if costs dropped 2%?");
  assert.equal(cost && cost.kind, "cost-pct");
  assert.equal(cost && cost.amount, -2);
  const cheaper = applyWhatIf(1000, 200, cost!);
  assert.equal(cheaper.sales, 1000);
  assert.equal(cheaper.gp, 216);

  const volume = parseWhatIfQuestion("What if units were 8% higher?");
  assert.equal(volume && volume.kind, "volume-pct");
  const more = applyWhatIf(1000, 200, volume!);
  assert.equal(more.sales, 1080);
  assert.equal(more.gp, 216);
  assert.equal(more.gpPct, 20);

  const sales = parseWhatIfQuestion("What if sales were 10% higher and margin stayed the same?");
  assert.equal(sales && sales.kind, "sales-pct");
  assert.equal(sales && sales.amount, 10);

  const target = parseWhatIfQuestion("What if gross profit was 40%?");
  assert.equal(target && target.kind, "gp-target");
  assert.equal(target && target.amount, 40);
  assert.equal(applyWhatIf(1000, 200, target!).gpPct, 40);
});

test("a what-if scale keeps a breakdown in proportion with the book", function () {
  const scenario = parseWhatIfQuestion("What if my GP was 5 points higher?")!;
  const book = sliceFromBook(1000000, 280000, scenario);
  const east = scaleMoney(400000, book.salesFactor);
  const west = scaleMoney(600000, book.salesFactor);
  assert.equal(Math.round(east + west), Math.round(book.sales));
  const eastGp = scaleGp(400000, 80000, book);
  const westGp = scaleGp(600000, 200000, book);
  assert.equal(Math.round(eastGp + westGp), Math.round(book.gp));
});

test("Ask Mike routes what-if questions to the what-if tool and leaves actual GP alone", function () {
  assert.deepEqual(suggestAskTools("What if my GP was 5 points higher, how would it impact sales?"), ["run_what_if"]);
  assert.deepEqual(suggestAskTools("What is YTD GP% on invoices?"), ["get_invoice_kpis"]);
});

test("open-order restates move dollars and leave order counts", function () {
  const scales = fakeScales("What if prices were 3% higher?");
  const next = restateOpenOrders(
    {
      kpis: { sales: 1000, orderAmt: 1100, gp: 200, orders: 12 },
      map: [{ state: "TX", total: 400, count: 2 }],
    },
    scales
  );
  assert.equal(next.kpis.orders, 12);
  assert.equal(next.kpis.sales, scaleMoney(1000, scales.window.salesFactor));
  assert.equal(next.kpis.orderAmt, scaleMoney(1100, scales.window.salesFactor));
  assert.equal(next.kpis.gp, scaleGp(1000, 200, scales.window));
  assert.equal(next.map[0].count, 2);
  assert.equal(next.map[0].total, scaleMoney(400, scales.window.salesFactor));
});

test("backorder qty scales only for volume or sales percent", function () {
  const priced = fakeScales("What if prices were 3% higher?");
  const volume = fakeScales("What if units were 8% higher?");
  const payload = {
    kpis: { dollars: 500, qty: 10, notOnPoDollars: 100, notOnPoQty: 2, lines: 7 },
    salesmen: [{ dollars: 500, qty: 10 }],
  };
  const afterPrice = restateBackorders(payload, priced);
  assert.equal(afterPrice.kpis.lines, 7);
  assert.equal(afterPrice.kpis.qty, 10);
  assert.equal(afterPrice.kpis.dollars, scaleMoney(500, priced.window.salesFactor));
  const afterVolume = restateBackorders(payload, volume);
  assert.equal(afterVolume.kpis.qty, 10.8);
  assert.equal(afterVolume.salesmen[0].qty, 10.8);
});

test("quote restates scale quoted dollars and keep quote counts", function () {
  const scales = fakeScales("What if prices were 3% higher?");
  const next = restateQuotes(
    {
      kpis: {
        quoted: 2000,
        gp: 400,
        gpPct: 20,
        quotes: 8,
        openQuoted: 500,
        openGp: 100,
        openQuotes: 3,
      },
    },
    scales
  );
  assert.equal(next.kpis.quotes, 8);
  assert.equal(next.kpis.openQuotes, 3);
  assert.equal(next.kpis.quoted, scaleMoney(2000, scales.window.salesFactor));
  assert.equal(next.kpis.openQuoted, scaleMoney(500, scales.window.salesFactor));
});

test("convert X% of open quotes moves open count into fulfilled", function () {
  const scales = fakeScales("Convert 20% of open quotes");
  const next = restateQuotes(
    {
      kpis: {
        quoted: 2000,
        gp: 400,
        quotes: 10,
        fulfilledPct: 40,
        openPct: 30,
        openQuoted: 500,
        openQuotes: 3,
        openGp: 100,
      },
      conversion: [
        { label: "Converted", value: 4 },
        { label: "Open", value: 3 },
      ],
    },
    scales
  );
  assert.equal(next.kpis.quoted, 2000);
  assert.equal(next.kpis.openQuotes, 2);
  assert.equal(next.kpis.openQuoted, 400);
  assert.equal(next.kpis.fulfilledPct, 50);
  assert.equal(next.conversion[0].value, 5);
  assert.equal(next.conversion[1].value, 2);

  const customers = restateQuoteCustomers(
    {
      kpis: { avgQuote: 250, fulfilledPct: 50 },
      topSales: [{ sales: 500, quotes: 4, converted: 2, avgQuote: 125, fulfilledPct: 50 }],
    },
    scales
  );
  assert.equal(customers.topSales[0].converted, 2.4);
  assert.equal(customers.kpis.fulfilledPct, 60);
});

test("quote customer restates scale sales and average quote", function () {
  const scales = fakeScales("What if prices were 3% higher?");
  const next = restateQuoteCustomers(
    {
      kpis: { avgQuote: 250, fulfilledPct: 40 },
      topSales: [{ sales: 500, quotes: 2, avgQuote: 250 }],
    },
    scales
  );
  assert.equal(next.kpis.fulfilledPct, 40);
  assert.equal(next.topSales[0].quotes, 2);
  assert.equal(next.topSales[0].sales, scaleMoney(500, scales.window.salesFactor));
  assert.equal(next.topSales[0].avgQuote, next.topSales[0].sales / 2);
});

test("open-order drilldown restates merchandise and unit price unless volume", function () {
  const priced = fakeScales("What if prices were 3% higher?");
  const volume = fakeScales("What if units were 8% higher?");
  const data = {
    dash: "orders",
    rows: [{ openMdse: 100, gp: 20, qty: 10, price: 5 }],
    totals: { revenue: 100, gp: 20 },
  };
  const afterPrice = restateDrilldown(data, priced);
  assert.equal(afterPrice.rows[0].qty, 10);
  assert.equal(afterPrice.rows[0].openMdse, scaleMoney(100, priced.window.salesFactor));
  assert.equal(afterPrice.rows[0].price, scaleMoney(5, priced.window.salesFactor));
  const afterVolume = restateDrilldown(data, volume);
  assert.equal(afterVolume.rows[0].qty, 10.8);
  assert.equal(afterVolume.rows[0].price, 5);
});

test("What If open-order routes reuse live pages and scale the open-order APIs", function () {
  const tabs = read("app/lib/nav/tabs.ts");
  assert.match(tabs, /id: "what-if-invoice"/);
  assert.match(tabs, /id: "what-if-open-orders"/);
  assert.match(tabs, /id: "what-if-returns"/);
  assert.match(tabs, /id: "what-if-gl"/);
  assert.match(tabs, /id: "what-if-ar"/);
  assert.match(tabs, /id: "what-if-ap"/);
  assert.match(tabs, /id: "what-if-inventory"/);
  assert.match(tabs, /id: "what-if-operations"/);
  assert.match(tabs, /id: "what-if-purchasing"/);
  assert.match(tabs, /grantOf: "what-if"/);
  assert.match(tabs, /path: "\/what-if\/open-orders\/orders"/);
  assert.match(tabs, /path: "\/what-if\/open-orders\/backorders"/);
  assert.match(tabs, /path: "\/what-if\/open-orders\/quotes"/);
  assert.match(tabs, /path: "\/what-if\/open-orders\/customer-breakdown"/);
  assert.match(tabs, /"\/api\/open-orders"/);
  assert.match(read("app/what-if/open-orders/orders/page.tsx"), /open-order-dash\/orders\/page/);
  assert.match(read("app/what-if/open-orders/backorders/page.tsx"), /open-order-dash\/backorders\/page/);
  assert.match(read("app/what-if/open-orders/quotes/page.tsx"), /open-order-dash\/quotes\/page/);
  assert.match(read("app/what-if/open-orders/customer-breakdown/page.tsx"), /open-order-dash\/customer-breakdown\/page/);
  assert.match(read("app/what-if/open-orders/drilldown/page.tsx"), /open-order-dash\/drilldown\/page/);
  assert.match(read("app/api/open-orders/route.ts"), /restateOpenOrders/);
  assert.match(read("app/api/open-orders/backorders/route.ts"), /restateBackorders/);
  assert.match(read("app/api/quotes/route.ts"), /restateQuotes/);
  assert.match(read("app/api/quotes/customers/route.ts"), /restateQuoteCustomers/);
  assert.match(read("app/lib/useOpenOrderQuery.ts"), /params.set\("whatIf", whatIf\)/);
  assert.match(read("app/components/WhatIfBanner.tsx"), /\/what-if\/open-orders/);
  assert.match(read("app/components/Sidebar.tsx"), /path.indexOf\("\/open-order-dash"\) === 0/);
  assert.match(read("app/components/ContextMenu.tsx"), /\/what-if\/open-orders/);
  const hub = read("app/what-if/page.tsx");
  const invoiceHub = read("app/what-if/invoice/page.tsx");
  const openHub = read("app/what-if/open-orders/page.tsx");
  const returnsHub = read("app/what-if/returns/page.tsx");
  const glHub = read("app/what-if/gl/page.tsx");
  const arHub = read("app/what-if/ar/page.tsx");
  const apHub = read("app/what-if/ap/page.tsx");
  const inventoryHub = read("app/what-if/inventory/page.tsx");
  const operationsHub = read("app/what-if/operations/page.tsx");
  const purchasingHub = read("app/what-if/purchasing/page.tsx");
  const catalog = read("app/lib/whatIf/promptCatalog.ts");
  assert.match(hub, /WHAT_IF_CATEGORIES/);
  assert.match(hub, /sessionHasGlAccess/);
  assert.doesNotMatch(hub, /GP X points higher/);
  assert.doesNotMatch(hub, /Clear orders older than X days/);
  assert.match(invoiceHub, /INVOICE_SECTIONS/);
  assert.match(openHub, /OPEN_ORDER_SECTIONS/);
  assert.match(returnsHub, /RETURNS_SECTIONS/);
  assert.match(glHub, /GL_SECTIONS/);
  assert.match(arHub, /AR_SECTIONS/);
  assert.match(apHub, /AP_SECTIONS/);
  assert.match(inventoryHub, /INVENTORY_SECTIONS/);
  assert.match(operationsHub, /OPERATIONS_SECTIONS/);
  assert.match(purchasingHub, /PURCHASING_SECTIONS/);
  const promptPage = read("app/what-if/WhatIfPromptPage.tsx");
  assert.match(promptPage, /type="range"/);
  assert.match(promptPage, /score-slider/);
  assert.match(catalog, /step: 25000/);
  assert.match(catalog, /GP X points higher/);
  assert.match(catalog, /Prices X% higher/);
  assert.match(catalog, /Sales X% higher, margin stays/);
  assert.match(catalog, /Costs drop X%/);
  assert.match(catalog, /Rebuild invoice/);
  assert.match(catalog, /Rebuild open orders/);
  assert.match(catalog, /Rebuild backorders/);
  assert.match(catalog, /Rebuild quotes/);
  assert.match(catalog, /Rebuild customer breakdown/);
  assert.match(catalog, /Clear orders older than X days/);
  assert.match(catalog, /Cancel X% of backorders/);
  assert.match(catalog, /Increase costs by X%/);
  assert.match(catalog, /Ship all shippable orders/);
  assert.match(catalog, /Lose largest customer/);
  assert.match(catalog, /Prioritize highest-margin orders/);
  assert.match(catalog, /Increase warehouse capacity/);
  assert.match(catalog, /Simulate supplier delays/);
  assert.match(catalog, /Convert X% of open quotes/);
  assert.match(catalog, /Raise prices by X%/);
  assert.match(catalog, /Rebuild returns/);
  assert.match(catalog, /Reduce total returns by X%/);
  assert.match(catalog, /Top 5 returned products improve X%/);
  assert.match(catalog, /Every customer below X% return rate/);
  assert.match(catalog, /Company to the company average/);
  assert.match(catalog, /Worst branch returns drop X%/);
  assert.match(catalog, /Returns increase X% next quarter/);
  assert.match(catalog, /Rebuild P&L/);
  assert.match(catalog, /Rebuild ratios/);
  assert.match(catalog, /Rebuild balance sheet/);
  assert.match(catalog, /Gross margin X points higher/);
  assert.match(catalog, /Operating expenses drop X%/);
  assert.match(catalog, /Five largest operating expenses drop X%/);
  assert.match(catalog, /Payroll expenses up X%/);
  assert.match(catalog, /Cost of goods sold up X%/);
  assert.match(catalog, /Revenue up X% at current gross margin/);
  assert.match(catalog, /Improve operating profit by \$X/);
  assert.match(catalog, /Customers pay invoices X days faster/);
  assert.match(catalog, /Accounts receivable down \$X/);
  assert.match(catalog, /Inventory down X%/);
  assert.match(catalog, /Supplier payment terms \+X days/);
  assert.match(catalog, /Pay down \$X in debt/);
  assert.match(catalog, /Purchase \$X in new equipment/);
  assert.match(catalog, /Sales decline X% next quarter/);
  assert.match(catalog, /Gross margin X points lower/);
  assert.doesNotMatch(catalog, /Hit budget on every P&L line/);
  assert.doesNotMatch(catalog, /Cash from operations X% higher/);
  assert.ok(catalog.indexOf('path: "/what-if/invoice"') < catalog.indexOf('path: "/what-if/open-orders"'));
  assert.ok(catalog.indexOf('path: "/what-if/open-orders"') < catalog.indexOf('path: "/what-if/returns"'));
  assert.ok(catalog.indexOf('path: "/what-if/returns"') < catalog.indexOf('path: "/what-if/gl"'));
  assert.ok(catalog.indexOf('path: "/what-if/gl"') < catalog.indexOf('path: "/what-if/ar"'));
  assert.ok(catalog.indexOf('path: "/what-if/ar"') < catalog.indexOf('path: "/what-if/ap"'));
  assert.ok(catalog.indexOf('path: "/what-if/ap"') < catalog.indexOf('path: "/what-if/inventory"'));
  assert.ok(catalog.indexOf('path: "/what-if/inventory"') < catalog.indexOf('path: "/what-if/operations"'));
  assert.ok(catalog.indexOf('path: "/what-if/operations"') < catalog.indexOf('path: "/what-if/purchasing"'));
  assert.match(catalog, /Collect X% of outstanding receivables/);
  assert.match(catalog, /Collect X% of overdue invoices/);
  assert.match(catalog, /Top X overdue customers pay in full/);
  assert.match(catalog, /Largest overdue customer pays X%/);
  assert.match(catalog, /Overdue share of AR down to X%/);
  assert.match(catalog, /On-time payment rate to X%/);
  assert.match(catalog, /DSO down X days/);
  assert.match(catalog, /Pay X% of outstanding AP/);
  assert.match(catalog, /Pay X% of overdue AP/);
  assert.match(catalog, /Capture X% of available discounts/);
  assert.match(catalog, /Available discounts down X%/);
  assert.match(catalog, /Days to pay \+X days/);
  assert.match(catalog, /Days to pay set to X/);
  assert.doesNotMatch(catalog, /collected 10% of receivables older than 120 days/);
  assert.doesNotMatch(catalog, /major customer stopped making payments/);
  assert.match(catalog, /Replenish the top X shortages/);
  assert.match(catalog, /Cut shortage dollars X%/);
  assert.match(catalog, /Spend \$X on the shortage gap/);
  assert.match(catalog, /Receive outstanding POs today/);
  assert.match(catalog, /Reduce inventory value X%/);
  assert.match(catalog, /Raise GMROI to X by cutting stock/);
  assert.match(catalog, /Gross margin \+X points, stock stays/);
  assert.match(catalog, /12-week demand X% higher/);
  assert.match(catalog, /step: 100000/);
  assert.doesNotMatch(catalog, /safety stock/);
  assert.doesNotMatch(catalog, /warehouse transfer/);
  assert.doesNotMatch(catalog, /best way to spend/);
  assert.match(catalog, /Fill rate to X%/);
  assert.match(catalog, /Reduce backorders X%/);
  assert.match(catalog, /Clear backorders older than X days/);
  assert.match(catalog, /Replenish the top X backordered products/);
  assert.match(catalog, /Every writer processes X% more orders/);
  assert.match(catalog, /Shipping delays over 3 days down X%/);
  assert.match(catalog, /Eliminate warehouse exception SKUs/);
  assert.match(catalog, /Maximize fulfillment from on-hand stock/);
  assert.doesNotMatch(catalog, /staffing hours/);
  assert.doesNotMatch(catalog, /14-day delay/);
  assert.doesNotMatch(catalog, /Warehouse 2 to Warehouse 1/);
  assert.doesNotMatch(catalog, /peak season/);
  assert.match(catalog, /Reduce open POs X%/);
  assert.match(catalog, /Reduce commitments \$X/);
  assert.match(catalog, /Close POs older than X days/);
  assert.match(catalog, /Top 5 vendors X% lower prices/);
  assert.match(catalog, /Largest supplier delayed X days/);
  assert.match(catalog, /Eliminate POs with no promise date/);
  assert.match(catalog, /Receive X% of outstanding PO qty/);
  assert.match(catalog, /Monthly purchasing activity X% higher/);
  assert.doesNotMatch(catalog, /\$1 million purchasing budget/);
  assert.doesNotMatch(catalog, /maximize orders fulfilled/);
  assert.doesNotMatch(catalog, /redirected purchasing/);
});

test("open-order what-if prompts parse, encode, and restate the open book", function () {
  const gp = parseWhatIfQuestion("What if my GP was 5 points higher, how would it impact sales?");
  assert.equal(destForInvoiceQuestion(gp!), "/what-if/invoice/overview");
  assert.equal(destForOpenOrderQuestion(gp!), null);
  const older = parseWhatIfQuestion("What if we clear orders older than 90 days?");
  assert.equal(older && older.kind, "oo-clear-older");
  assert.equal(older && older.amount, 90);
  assert.equal(destForInvoiceQuestion(older!), null);
  assert.equal(destForReturnsQuestion(older!), null);
  assert.equal(destForOpenOrderQuestion(older!), "/what-if/open-orders/orders");
  assert.equal(encodeWhatIf(older!), "oo-clear-older:90");
  assert.deepEqual(parseWhatIfParam("oo-clear-older:90"), older);

  const cancel = parseWhatIfQuestion("Cancel 25% of backorders");
  assert.equal(cancel && cancel.kind, "oo-cancel-bo");
  assert.equal(cancel && cancel.amount, 25);

  assert.equal(parseWhatIfQuestion("Ship all shippable orders")?.kind, "oo-ship-shippable");
  assert.equal(parseWhatIfQuestion("Lose the largest customer")?.kind, "oo-lose-largest");
  assert.equal(parseWhatIfQuestion("Prioritize highest-margin orders")?.kind, "oo-prioritize-margin");
  assert.equal(parseWhatIfQuestion("Increase warehouse capacity")?.kind, "oo-warehouse-capacity");
  assert.equal(parseWhatIfQuestion("Simulate supplier delays")?.kind, "oo-supplier-delay");
  const convert = parseWhatIfQuestion("Convert 20% of open quotes");
  assert.equal(convert && convert.kind, "quote-convert");
  assert.equal(convert && convert.amount, 20);
  assert.equal(encodeWhatIf(convert!), "quote-convert:20");

  const payload = {
    kpis: { sales: 1000, orderAmt: 1100, gp: 200, orders: 10 },
    status: [
      { label: "Back Order", value: 4, sales: 400, gp: 40 },
      { label: "Shippable", value: 6, sales: 600, gp: 160 },
    ],
    aging: [
      { label: "0-30 Days", value: 5, sales: 500 },
      { label: "91-150 Days", value: 5, sales: 500 },
    ],
    map: [{ state: "TX", total: 1000, count: 10, avg: 100 }],
    topCustomer: { name: "Acme", sales: 300, gp: 60, orders: 2 },
    marginHigh: { sales: 400, gp: 160, orders: 3 },
  };

  const cleared = restateOpenOrders(payload, {
    scenario: older!,
    window: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    ytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    lytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    mtd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    prior: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
  });
  assert.equal(cleared.kpis.sales, 500);
  assert.equal(cleared.aging.length, 1);
  assert.equal(cleared.aging[0].label, "0-30 Days");

  const cancelled = restateOpenOrders(payload, {
    scenario: cancel!,
    window: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    ytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    lytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    mtd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    prior: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
  });
  assert.equal(cancelled.kpis.sales, 900);
  assert.equal(
    cancelled.status.filter(function (row: { label: string }) {
      return row.label === "Back Order";
    })[0].value,
    3
  );

  const shipped = restateOpenOrders(payload, {
    scenario: { kind: "oo-ship-shippable", amount: 1, hold: "cost" },
    window: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    ytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    lytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    mtd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    prior: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
  });
  assert.equal(shipped.kpis.sales, 400);

  const lost = restateOpenOrders(payload, {
    scenario: { kind: "oo-lose-largest", amount: 1, hold: "cost" },
    window: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    ytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    lytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    mtd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    prior: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
  });
  assert.equal(lost.kpis.sales, 700);

  const bo = restateBackorders(
    { kpis: { dollars: 400, qty: 20, notOnPoDollars: 40, notOnPoQty: 2, lines: 8 }, salesmen: [{ dollars: 400, qty: 20 }] },
    {
      scenario: { kind: "oo-cancel-bo", amount: 25, hold: "cost" },
      window: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
      ytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
      lytd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
      mtd: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
      prior: sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" }),
    }
  );
  assert.equal(bo.kpis.dollars, 300);
  assert.equal(bo.kpis.qty, 15);
});

test("returns what-if prompts parse, encode, and restate the returns book", function () {
  const reduce = parseWhatIfQuestion("What if we reduced total returns by 20%?");
  assert.equal(reduce && reduce.kind, "ret-pct");
  assert.equal(reduce && reduce.amount, -20);
  assert.equal(destForInvoiceQuestion(reduce!), null);
  assert.equal(destForOpenOrderQuestion(reduce!), null);
  assert.equal(destForReturnsQuestion(reduce!), "/what-if/returns/overview");
  assert.equal(encodeWhatIf(reduce!), "ret-pct:-20");
  assert.deepEqual(parseWhatIfParam("ret-pct:-20"), reduce);

  const top = parseWhatIfQuestion("What if our top 5 returned products improved by 30%?");
  assert.equal(top && top.kind, "ret-top-products");
  assert.equal(top && top.amount, 30);

  const cap = parseWhatIfQuestion("What if every customer had a return rate below 5%?");
  assert.equal(cap && cap.kind, "ret-cap-rate");
  assert.equal(cap && cap.amount, 5);

  const company = parseWhatIfQuestion("What if Acme reduced returns to the company average?");
  assert.equal(company && company.kind, "ret-company-avg");
  assert.equal(company && company.name, "Acme");
  assert.equal(encodeWhatIf(company!), "ret-company-avg:1:n:Acme");
  assert.deepEqual(parseWhatIfParam("ret-company-avg:1:n:Acme"), company);

  const branch = parseWhatIfQuestion("What if all returns from the worst-performing branch dropped by 25%?");
  assert.equal(branch && branch.kind, "ret-worst-branch");
  assert.equal(branch && branch.amount, 25);

  const up = parseWhatIfQuestion("What if returns increased 15% next quarter?");
  assert.equal(up && up.kind, "ret-pct");
  assert.equal(up && up.amount, 15);

  const blank = sliceFromBook(1, 0, { kind: "sales-pct", amount: 10, hold: "cost" });
  function scales(scenario: NonNullable<typeof reduce>, mix?: WhatIfScales["returnsMix"]): WhatIfScales {
    return {
      scenario: scenario,
      window: blank,
      ytd: blank,
      lytd: blank,
      mtd: blank,
      prior: blank,
      returnsMix: mix,
    };
  }

  const overview = restateReturnsOverview(
    {
      kpis: { returnSales: 1000, returnQty: 50, returnGp: 200, returnLines: 10, grossSales: 20000, pctOfSales: 0.05 },
      monthly: [{ yearmonth: "2026-01", current: 1000, prior: 800 }],
      topProducts: [
        { label: "A", value: 400 },
        { label: "B", value: 300 },
        { label: "C", value: 200 },
        { label: "D", value: 50 },
        { label: "E", value: 30 },
        { label: "F", value: 20 },
      ],
      topCustomers: [{ label: "Acme", value: 400, custNum: "1001" }],
    },
    scales(reduce!)
  );
  assert.equal(overview.kpis.returnSales, 800);
  assert.equal(overview.kpis.grossSales, 20000);
  assert.equal(overview.kpis.pctOfSales, 0.04);
  assert.equal(overview.monthly[0].current, 800);

  const improved = restateReturnsProducts(
    {
      rows: [
        { product: "A", returnSales: 400, sales: 1000, pctOfSales: 0.4 },
        { product: "B", returnSales: 300, sales: 900, pctOfSales: 0.3333 },
        { product: "C", returnSales: 200, sales: 800, pctOfSales: 0.25 },
        { product: "D", returnSales: 50, sales: 500, pctOfSales: 0.1 },
        { product: "E", returnSales: 30, sales: 300, pctOfSales: 0.1 },
        { product: "F", returnSales: 20, sales: 400, pctOfSales: 0.05 },
      ],
    },
    scales(top!)
  );
  assert.equal(improved.rows[0].returnSales, 280);
  assert.equal(improved.rows[5].returnSales, 20);

  const capped = restateReturnsCustomers(
    {
      rows: [
        { customer: "Acme", returnSales: 200, sales: 1000, pctOfSales: 0.2 },
        { customer: "Beta", returnSales: 50, sales: 2000, pctOfSales: 0.025 },
      ],
    },
    scales(cap!)
  );
  assert.equal(capped.rows[0].returnSales, 50);
  assert.equal(capped.rows[1].returnSales, 50);
  assert.equal(capped.rows[0].pctOfSales, 0.05);

  const averaged = restateReturnsCustomers(
    {
      kpis: { returnSales: 1000, grossSales: 20000, pctOfSales: 0.05 },
      rows: [
        { customer: "Acme", returnSales: 400, sales: 4000, pctOfSales: 0.1 },
        { customer: "Beta", returnSales: 600, sales: 16000, pctOfSales: 0.0375 },
      ],
    },
    scales(company!)
  );
  assert.equal(averaged.rows[0].returnSales, 200);
  assert.equal(averaged.rows[1].returnSales, 600);

  const worst = restateReturnsLines(
    {
      totals: { returnSales: 1000, returnQty: 40, returnGp: 100, returnLines: 8, grossSales: 20000 },
      rows: [
        { branch: "HOU", product: "A", qty: -4, absQty: 4, sales: 600, gp: 60 },
        { branch: "DAL", product: "B", qty: -2, absQty: 2, sales: 400, gp: 40 },
      ],
    },
    scales(branch!)
  );
  assert.equal(worst.rows[0].sales, 450);
  assert.equal(worst.rows[1].sales, 400);
  assert.equal(worst.totals.returnSales, 850);

  const risen = restateReturnsOverview(
    { kpis: { returnSales: 1000, returnQty: 50, returnGp: 200, returnLines: 10, grossSales: 20000, pctOfSales: 0.05 } },
    scales(up!)
  );
  assert.equal(risen.kpis.returnSales, 1150);
  assert.equal(risen.kpis.grossSales, 20000);

  assert.match(read("app/lib/nav/tabs.ts"), /path: "\/what-if\/returns\/overview"/);
  assert.match(read("app/what-if/returns/overview/page.tsx"), /returns-dash\/overview\/page/);
  assert.match(read("app/what-if/returns/lines/page.tsx"), /returns-dash\/lines\/page/);
  assert.match(read("app/what-if/returns/customers/page.tsx"), /returns-dash\/customers\/page/);
  assert.match(read("app/what-if/returns/products/page.tsx"), /returns-dash\/products\/page/);
  assert.match(read("app/api/returns/overview/route.ts"), /restateReturnsOverview/);
  assert.match(read("app/api/returns/customers/route.ts"), /restateReturnsCustomers/);
  assert.match(read("app/api/returns/products/route.ts"), /restateReturnsProducts/);
  assert.match(read("app/api/returns/lines/route.ts"), /restateReturnsLines/);
  assert.match(read("app/lib/useReturnsQuery.ts"), /params.set\("whatIf", whatIf\)/);
  assert.match(read("app/components/WhatIfBanner.tsx"), /\/what-if\/returns/);
  assert.match(read("app/components/ContextMenu.tsx"), /\/what-if\/returns/);
  assert.match(read("app/components/Sidebar.tsx"), /path.indexOf\("\/returns-dash"\) === 0/);
});

test("GL what-if prompts parse, encode, and restate the GL book", function () {
  const sales = parseWhatIfQuestion("What if sales declined by 10% next quarter?");
  assert.equal(sales && sales.kind, "gl-sales-pct");
  assert.equal(sales && sales.amount, -10);
  assert.equal(destForInvoiceQuestion(sales!), null);
  assert.equal(destForOpenOrderQuestion(sales!), null);
  assert.equal(destForReturnsQuestion(sales!), null);
  assert.equal(destForGlQuestion(sales!), "/what-if/gl/overview");
  assert.equal(encodeWhatIf(sales!), "gl-sales-pct:-10");
  assert.deepEqual(parseWhatIfParam("gl-sales-pct:-10"), sales);

  const opex = parseWhatIfQuestion("What if operating expenses decreased by 10%?");
  assert.equal(opex && opex.kind, "gl-opex-pct");
  assert.equal(opex && opex.amount, -10);
  assert.equal(destForGlQuestion(opex!), "/what-if/gl/statements/pl");

  const gm = parseWhatIfQuestion("What if gross margin improved by 2 percentage points?");
  assert.equal(gm && gm.kind, "gl-gm-points");
  assert.equal(gm && gm.amount, 2);
  assert.equal(destForGlQuestion(gm!), "/what-if/gl/statements/pl");

  const gmDown = parseWhatIfQuestion("What if gross margin declined by 3 percentage points?");
  assert.equal(gmDown && gmDown.kind, "gl-gm-points");
  assert.equal(gmDown && gmDown.amount, -3);

  const topOpex = parseWhatIfQuestion("What if our five largest operating expenses decreased by 15%?");
  assert.equal(topOpex && topOpex.kind, "gl-top-opex");
  assert.equal(topOpex && topOpex.amount, 15);

  const payroll = parseWhatIfQuestion("What if payroll expenses increased by 5%?");
  assert.equal(payroll && payroll.kind, "gl-payroll-pct");
  assert.equal(payroll && payroll.amount, 5);

  const cogs = parseWhatIfQuestion("What if cost of goods sold increased by 5%?");
  assert.equal(cogs && cogs.kind, "gl-cogs-pct");
  assert.equal(cogs && cogs.amount, 5);

  const revGm = parseWhatIfQuestion("What if revenue increased by 10% at our current gross margin?");
  assert.equal(revGm && revGm.kind, "gl-rev-gm");
  assert.equal(revGm && revGm.amount, 10);

  const profit = parseWhatIfQuestion("What if we wanted to improve operating profit by $500,000?");
  assert.equal(profit && profit.kind, "gl-op-profit-amt");
  assert.equal(profit && profit.amount, 500000);
  assert.equal(encodeWhatIf(profit!), "gl-op-profit-amt:500000");

  const dso = parseWhatIfQuestion("What if customers paid their invoices 15 days faster?");
  assert.equal(dso && dso.kind, "gl-dso-days");
  assert.equal(dso && dso.amount, 15);
  assert.equal(destForGlQuestion(dso!), "/what-if/gl/ratios");

  const ar = parseWhatIfQuestion("What if accounts receivable decreased by $1 million through collections?");
  assert.equal(ar && ar.kind, "gl-ar-amt");
  assert.equal(ar && ar.amount, 1000000);

  const inv = parseWhatIfQuestion("What if inventory decreased by 20% through sales or liquidation?");
  assert.equal(inv && inv.kind, "gl-inv-pct");
  assert.equal(inv && inv.amount, 20);

  const dpo = parseWhatIfQuestion("What if supplier payment terms increased by 15 days?");
  assert.equal(dpo && dpo.kind, "gl-dpo-days");
  assert.equal(dpo && dpo.amount, 15);

  const debt = parseWhatIfQuestion("What if we paid down $500,000 in debt?");
  assert.equal(debt && debt.kind, "gl-debt-amt");
  assert.equal(debt && debt.amount, 500000);
  assert.equal(destForGlQuestion(debt!), "/what-if/gl/statements/bs");

  const capex = parseWhatIfQuestion("What if we purchased $250,000 in new equipment?");
  assert.equal(capex && capex.kind, "gl-capex-amt");
  assert.equal(capex && capex.amount, 250000);

  const gp = parseWhatIfQuestion("What if my GP was 5 points higher, how would it impact sales?");
  assert.equal(destForGlQuestion(gp!), null);

  function line(id: string, label: string, kind: "line" | "subtotal" | "total", sectionId: string, money: ReturnType<typeof finishMoney>) {
    return { id: id, label: label, kind: kind, sectionId: sectionId, indent: 0, money: money, accountCount: 1 };
  }
  const pl = {
    kind: "pl" as const,
    lines: [
      line("sales-product", "Product sales", "line", "revenue", finishMoney(100, 1000, 900, 1100, 1200)),
      line("sales-other", "Other sales", "line", "revenue", finishMoney(10, 100, 80, 90, 110)),
      line("net-sales", "Net sales", "subtotal", "revenue", finishMoney(110, 1100, 980, 1190, 1310)),
      line("cogs", "Cost of goods", "line", "cos", finishMoney(70, 700, 650, 720, 800)),
      line("total-cos", "Total cost of sales", "subtotal", "cos", finishMoney(70, 700, 650, 720, 800)),
      line("gross-profit", "Gross profit", "subtotal", "cos", finishMoney(40, 400, 330, 470, 510)),
      line("payroll", "Payroll", "line", "opex", finishMoney(20, 200, 180, 190, 220)),
      line("occupancy", "Occupancy", "line", "opex", finishMoney(10, 100, 90, 95, 110)),
      line("total-opex", "Total operating expenses", "subtotal", "opex", finishMoney(30, 300, 270, 285, 330)),
      line("net-income", "Net income", "total", "net", finishMoney(10, 100, 60, 185, 180)),
    ],
  };

  const afterSales = restateGlStatement(pl, sales!);
  assert.equal(afterSales.lines[0].money.ytd, 900);
  assert.equal(afterSales.lines[1].money.ytd, 100);
  assert.equal(afterSales.lines[2].money.ytd, 1000);
  assert.equal(afterSales.lines[0].money.priorYear, 900);

  const afterOpex = restateGlStatement(pl, opex!);
  assert.equal(afterOpex.lines[6].money.ytd, 180);
  assert.equal(afterOpex.lines[7].money.ytd, 90);
  assert.equal(afterOpex.lines[8].money.ytd, 270);
  assert.equal(afterOpex.lines[9].money.ytd, 130);

  const afterGm = restateGlStatement(pl, gm!);
  assert.equal(afterGm.lines[0].money.ytd, 1000);
  assert.equal(afterGm.lines[3].money.ytd, 678);
  assert.equal(afterGm.lines[5].money.ytd, 422);

  const afterTop = restateGlStatement(pl, topOpex!);
  assert.equal(afterTop.lines[6].money.ytd, 170);
  assert.equal(afterTop.lines[7].money.ytd, 85);
  assert.equal(afterTop.lines[8].money.ytd, 255);

  const afterPayroll = restateGlStatement(pl, payroll!);
  assert.equal(afterPayroll.lines[6].money.ytd, 210);
  assert.equal(afterPayroll.lines[7].money.ytd, 100);

  const afterCogs = restateGlStatement(pl, cogs!);
  assert.equal(afterCogs.lines[3].money.ytd, 735);
  assert.equal(afterCogs.lines[0].money.ytd, 1000);

  const afterRev = restateGlStatement(pl, revGm!);
  assert.equal(afterRev.lines[0].money.ytd, 1100);
  assert.equal(afterRev.lines[1].money.ytd, 110);
  assert.equal(afterRev.lines[3].money.ytd, 770);

  const afterProfit = restateGlStatement(pl, { kind: "gl-op-profit-amt", amount: 50, hold: "cost" });
  assert.equal(afterProfit.lines[8].money.ytd, 250);
  assert.equal(afterProfit.lines[9].money.ytd, 150);

  const bs = {
    kind: "bs" as const,
    lines: [
      line("cash", "Cash", "line", "ca", finishMoney(800000, 800000, 700000, 800000, 800000)),
      line("ar", "Accounts receivable", "line", "ca", finishMoney(2000000, 2000000, 1800000, 2000000, 2000000)),
      line("inv", "Inventory", "line", "ca", finishMoney(1000000, 1000000, 900000, 1000000, 1000000)),
      line("total-ca", "Total current assets", "subtotal", "ca", finishMoney(3800000, 3800000, 3400000, 3800000, 3800000)),
      line("ppe", "Property & equipment", "line", "nca", finishMoney(500000, 500000, 400000, 500000, 500000)),
      line("np", "Notes / debt", "line", "ncl", finishMoney(600000, 600000, 650000, 600000, 600000)),
    ],
  };
  const afterAr = restateGlStatement(bs, ar!);
  assert.equal(afterAr.lines[0].money.ytd, 1800000);
  assert.equal(afterAr.lines[1].money.ytd, 1000000);
  assert.equal(afterAr.lines[3].money.ytd, 3800000);

  const afterInv = restateGlStatement(bs, inv!);
  assert.equal(afterInv.lines[2].money.ytd, 800000);
  assert.equal(afterInv.lines[0].money.ytd, 1000000);

  const afterDebt = restateGlStatement(bs, debt!);
  assert.equal(afterDebt.lines[0].money.ytd, 300000);
  assert.equal(afterDebt.lines[5].money.ytd, 100000);

  const afterCapex = restateGlStatement(bs, capex!);
  assert.equal(afterCapex.lines[0].money.ytd, 550000);
  assert.equal(afterCapex.lines[4].money.ytd, 750000);

  const overview = restateGlOverview(
    { kpis: { netSales: 1000, grossMarginPct: 0.28 }, compare: [{ group: "PSI", ac: 800, py: 700 }] },
    { kind: "gl-sales-pct", amount: 10, hold: "cost" }
  );
  assert.equal(overview.kpis.netSales, 1100);
  assert.equal(overview.compare[0].ac, 880);

  const ratios = restateGlRatios(
    { netSales: 1000, cards: [{ key: "grossMarginPct", value: 0.28, prior: 0.26 }], trend: [{ grossMarginPct: 28 }] },
    gm!
  );
  assert.equal(ratios.cards[0].value, 0.3);
  assert.equal(ratios.trend[0].grossMarginPct, 30);

  const ratioDpo = restateGlRatios(
    { cards: [{ key: "dpo", value: 40 }, { key: "dso", value: 45 }, { key: "dio", value: 60 }, { key: "ccc", value: 65 }] },
    dpo!
  );
  assert.equal(ratioDpo.cards[0].value, 55);
  assert.equal(ratioDpo.cards[3].value, 50);

  const cash = restateGlCashFlow(
    {
      beginCash: 100,
      operating: 50,
      investing: -10,
      financing: 5,
      endCash: 145,
      netChange: 45,
      sections: [
        { id: "operating", total: 50 },
        { id: "investing", total: -10 },
        { id: "financing", total: 5 },
      ],
      waterfall: [
        { name: "Beginning cash", kind: "total", section: "cash", start: 0, end: 100, value: 100 },
        { name: "Operations", kind: "change", section: "operating", start: 100, end: 150, value: 50 },
        { name: "Investing", kind: "change", section: "investing", start: 150, end: 140, value: -10 },
        { name: "Financing", kind: "change", section: "financing", start: 140, end: 145, value: 5 },
        { name: "Ending cash", kind: "total", section: "cash", start: 0, end: 145, value: 145 },
      ],
    },
    { kind: "gl-debt-amt", amount: 20, hold: "cost" }
  );
  assert.equal(cash.financing, -15);
  assert.equal(cash.endCash, 125);
  assert.equal(cash.sections[2].total, -15);

  const cashAr = restateGlCashFlow(
    { beginCash: 100, operating: 50, investing: 0, financing: 0, endCash: 150, netChange: 50, sections: [{ id: "operating", total: 50 }] },
    { kind: "gl-ar-amt", amount: 25, hold: "cost" }
  );
  assert.equal(cashAr.operating, 75);
  assert.equal(cashAr.endCash, 175);

  assert.match(read("app/lib/nav/tabs.ts"), /path: "\/what-if\/gl\/overview"/);
  assert.match(read("app/what-if/gl/overview/page.tsx"), /gl-dash\/overview\/page/);
  assert.match(read("app/what-if/gl/statements/pl/page.tsx"), /gl-dash\/statements\/pl\/page/);
  assert.match(read("app/what-if/gl/statements/bs/page.tsx"), /gl-dash\/statements\/bs\/page/);
  assert.match(read("app/what-if/gl/cash-flow/page.tsx"), /gl-dash\/cash-flow\/page/);
  assert.match(read("app/what-if/gl/ratios/page.tsx"), /gl-dash\/ratios\/page/);
  assert.match(read("app/api/gl/overview/route.ts"), /restateGlOverview/);
  assert.match(read("app/api/gl/statements/route.ts"), /restateGlStatement/);
  assert.match(read("app/api/gl/cash-flow/route.ts"), /restateGlCashFlow/);
  assert.match(read("app/api/gl/ratios/route.ts"), /restateGlRatios/);
  assert.match(read("app/lib/useGlQuery.ts"), /params.set\("whatIf", whatIf\)/);
  assert.match(read("app/components/WhatIfBanner.tsx"), /\/what-if\/gl/);
  assert.match(read("app/components/Sidebar.tsx"), /path.indexOf\("\/gl-dash"\) === 0/);
});

test("AR and AP what-if prompts parse, encode, and restate the open and paid books", function () {
  const collect = parseWhatIfQuestion("What if we collected 10% of all outstanding receivables today?");
  assert.equal(collect && collect.kind, "ar-collect-pct");
  assert.equal(collect && collect.amount, 10);
  assert.equal(destForArQuestion(collect!), "/what-if/ar/open");
  assert.equal(destForInvoiceQuestion(collect!), null);
  assert.equal(destForGlQuestion(collect!), null);
  assert.equal(encodeWhatIf(collect!), "ar-collect-pct:10");
  assert.deepEqual(parseWhatIfParam(encodeWhatIf(collect!)), collect);

  const overdue = parseWhatIfQuestion("What if we collected 25% of our overdue invoices?");
  assert.equal(overdue && overdue.kind, "ar-overdue-pct");
  assert.equal(overdue && overdue.amount, 25);

  const top = parseWhatIfQuestion("What if our five largest overdue customers paid their balances in full?");
  assert.equal(top && top.kind, "ar-top-overdue");
  assert.equal(top && top.amount, 5);

  const largest = parseWhatIfQuestion("What if our largest overdue customer paid 50% of their outstanding balance?");
  assert.equal(largest && largest.kind, "ar-largest-pct");
  assert.equal(largest && largest.amount, 50);

  const share = parseWhatIfQuestion("What if we reduced overdue receivables to 30% of total AR?");
  assert.equal(share && share.kind, "ar-overdue-share");
  assert.equal(share && share.amount, 30);

  const onTime = parseWhatIfQuestion("What if our on-time payment rate improved from 33.81% to 50%?");
  assert.equal(onTime && onTime.kind, "ar-ontime-pct");
  assert.equal(onTime && onTime.amount, 50);
  assert.equal(destForArQuestion(onTime!), "/what-if/ar/paid");

  const dso = parseWhatIfQuestion("What if we reduced average days sales outstanding (DSO) by 10 days?");
  assert.equal(dso && dso.kind, "ar-days-faster");
  assert.equal(dso && dso.amount, 10);

  const glDso = parseWhatIfQuestion("What if customers paid their invoices 15 days faster?");
  assert.equal(glDso && glDso.kind, "gl-dso-days");
  assert.equal(destForArQuestion(glDso!), null);

  const glAr = parseWhatIfQuestion("What if accounts receivable decreased by $1 million?");
  assert.equal(glAr && glAr.kind, "gl-ar-amt");

  const payAll = parseWhatIfQuestion("What if we paid all outstanding vendor invoices today?");
  assert.equal(payAll && payAll.kind, "ap-pay-pct");
  assert.equal(payAll && payAll.amount, 100);
  assert.equal(destForApQuestion(payAll!), "/what-if/ap/open");
  assert.equal(destForGlQuestion(payAll!), null);

  const payPct = parseWhatIfQuestion("What if we reduced outstanding AP by 25%?");
  assert.equal(payPct && payPct.kind, "ap-pay-pct");
  assert.equal(payPct && payPct.amount, 25);

  const overduePay = parseWhatIfQuestion("What if we paid all overdue vendor invoices immediately?");
  assert.equal(overduePay && overduePay.kind, "ap-overdue-pay");
  assert.equal(overduePay && overduePay.amount, 100);

  const capture = parseWhatIfQuestion("What if we captured 50% of available early-payment discounts?");
  assert.equal(capture && capture.kind, "ap-discount-capture");
  assert.equal(capture && capture.amount, 50);

  const captureAll = parseWhatIfQuestion("What if we captured 100% of available early-payment discounts?");
  assert.equal(captureAll && captureAll.kind, "ap-discount-capture");
  assert.equal(captureAll && captureAll.amount, 100);

  const cut = parseWhatIfQuestion("What if our vendors reduced available discounts by 50%?");
  assert.equal(cut && cut.kind, "ap-discount-pct");
  assert.equal(cut && cut.amount, 50);

  const dpoTarget = parseWhatIfQuestion("What if our average days to pay increased from 51 to 60 days?");
  assert.equal(dpoTarget && dpoTarget.kind, "ap-dpo-target");
  assert.equal(dpoTarget && dpoTarget.amount, 60);
  assert.equal(destForApQuestion(dpoTarget!), "/what-if/ap/payments");

  const dpoDays = parseWhatIfQuestion("What if our days to pay increased by 15 days?");
  assert.equal(dpoDays && dpoDays.kind, "ap-dpo-days");
  assert.equal(dpoDays && dpoDays.amount, 15);

  const glTerms = parseWhatIfQuestion("What if supplier payment terms increased by 15 days?");
  assert.equal(glTerms && glTerms.kind, "gl-dpo-days");
  assert.equal(destForApQuestion(glTerms!), null);

  const open = {
    kpis: { invoices: 40, balance: 1000, discount: 80, overdueInvoices: 10, overdueAmt: 400, overduePct: 40 },
    overdue: [
      { name: "Acme", total: 250, count: 4, pct: 62.5 },
      { name: "Beta", total: 150, count: 3, pct: 37.5 },
    ],
  };
  const afterCollect = restateArOpen(open, collect!);
  assert.equal(afterCollect.kpis.balance, 900);
  assert.equal(afterCollect.kpis.overdueAmt, 360);
  assert.equal(afterCollect.overdue[0].total, 225);

  const afterOverdue = restateArOpen(open, overdue!);
  assert.equal(afterOverdue.kpis.overdueAmt, 300);
  assert.equal(afterOverdue.kpis.balance, 900);

  const afterTop = restateArOpen(open, { kind: "ar-top-overdue", amount: 1, hold: "cost" });
  assert.equal(afterTop.kpis.overdueAmt, 150);
  assert.equal(afterTop.kpis.balance, 750);
  assert.equal(afterTop.overdue[0].total, 0);

  const afterLargest = restateArOpen(open, largest!);
  assert.equal(afterLargest.overdue[0].total, 125);
  assert.equal(afterLargest.kpis.balance, 875);

  const afterShare = restateArOpen(open, share!);
  assert.equal(afterShare.kpis.overduePct, 30);

  const paid = { kpis: { invoices: 20, paid: 500, onTimePct: 33.81, discount: 10, dpo: 42 } };
  const afterOnTime = restateArPaid(paid, onTime!);
  assert.equal(afterOnTime.kpis.onTimePct, 50);
  const afterDso = restateArPaid(paid, dso!);
  assert.equal(afterDso.kpis.dpo, 32);

  const apOpen = {
    kpis: { invoices: 12, balance: 800, discount: 40, overdueInvoices: 4, overdueAmt: 200, overduePct: 25 },
    overdue: [{ name: "Vendor", total: 200, count: 4, pct: 100 }],
    aging: [{ label: "0-30 Days", value: 600 }],
    discounts: [{ period: "2026", value: 40 }],
  };
  const afterPay = restateApOpen(apOpen, payPct!);
  assert.equal(afterPay.kpis.balance, 600);
  assert.equal(afterPay.kpis.discount, 30);
  const afterCapture = restateApOpen(apOpen, capture!);
  assert.equal(afterCapture.kpis.discount, 20);
  const afterCut = restateApOpen(apOpen, cut!);
  assert.equal(afterCut.kpis.discount, 20);
  const afterOverduePay = restateApOpen(apOpen, overduePay!);
  assert.equal(afterOverduePay.kpis.overdueAmt, 0);
  assert.equal(afterOverduePay.kpis.balance, 600);

  const apPaid = { kpis: { payments: 8, paid: 400, discount: 12, dso: 51 } };
  const afterTarget = restateApPaid(apPaid, dpoTarget!);
  assert.equal(afterTarget.kpis.dso, 60);
  const afterLater = restateApPaid(apPaid, dpoDays!);
  assert.equal(afterLater.kpis.dso, 66);

  const identity = applyWhatIf(1000, 200, collect!);
  assert.equal(identity.sales, 1000);
  assert.equal(identity.gp, 200);

  assert.match(read("app/what-if/ar/open/page.tsx"), /ar-ap-dash\/open\/page/);
  assert.match(read("app/what-if/ar/paid/page.tsx"), /ar-ap-dash\/paid\/page/);
  assert.match(read("app/what-if/ap/open/page.tsx"), /ar-ap-dash\/ap-open\/page/);
  assert.match(read("app/what-if/ap/payments/page.tsx"), /ar-ap-dash\/ap-payments\/page/);
  assert.match(read("app/api/ar/open/route.ts"), /restateArOpen/);
  assert.match(read("app/api/ar/paid/route.ts"), /restateArPaid/);
  assert.match(read("app/api/ap/open/route.ts"), /restateApOpen/);
  assert.match(read("app/api/ap/paid/route.ts"), /restateApPaid/);
  assert.match(read("app/lib/useArQuery.ts"), /params.set\("whatIf", whatIf\)/);
  assert.match(read("app/lib/useApQuery.ts"), /params.set\("whatIf", whatIf\)/);
  assert.match(read("app/components/WhatIfBanner.tsx"), /\/what-if\/ar/);
  assert.match(read("app/components/WhatIfBanner.tsx"), /\/what-if\/ap/);
  assert.match(read("app/components/Sidebar.tsx"), /path.indexOf\("\/ar-ap-dash"\) === 0/);
});

test("Inventory what-if prompts parse, encode, and restate the live snapshot", function () {
  const top = parseWhatIfQuestion("What if we replenished our 20 highest-value inventory shortages?");
  assert.equal(top && top.kind, "inv-short-top");
  assert.equal(top && top.amount, 20);
  assert.equal(destForInventoryQuestion(top!), "/what-if/inventory/shorts");
  assert.equal(destForInvoiceQuestion(top!), null);
  assert.equal(destForGlQuestion(top!), null);
  assert.equal(encodeWhatIf(top!), "inv-short-top:20");
  assert.deepEqual(parseWhatIfParam(encodeWhatIf(top!)), top);

  const shortPct = parseWhatIfQuestion("What if we eliminated 25% of shortage dollars?");
  assert.equal(shortPct && shortPct.kind, "inv-short-pct");
  assert.equal(shortPct && shortPct.amount, 25);

  const spend = parseWhatIfQuestion("What if we spent $500,000 against the shortage gap?");
  assert.equal(spend && spend.kind, "inv-buy-amt");
  assert.equal(spend && spend.amount, 500000);
  assert.equal(encodeWhatIf(spend!), "inv-buy-amt:500000");

  const receive = parseWhatIfQuestion("What if we received all outstanding purchase orders today?");
  assert.equal(receive && receive.kind, "inv-receive-po");
  assert.equal(receive && receive.amount, 1);

  const value = parseWhatIfQuestion("What if we reduced total inventory value by 10%?");
  assert.equal(value && value.kind, "inv-value-pct");
  assert.equal(value && value.amount, 10);
  assert.equal(destForInventoryQuestion(value!), "/what-if/inventory/value");

  const glInv = parseWhatIfQuestion("What if inventory decreased by 20% through sales or liquidation?");
  assert.equal(glInv && glInv.kind, "gl-inv-pct");
  assert.equal(destForInventoryQuestion(glInv!), null);

  const gmroi = parseWhatIfQuestion("What if we raised GMROI to 2.5 by reducing stock?");
  assert.equal(gmroi && gmroi.kind, "inv-gmroi-target");
  assert.equal(gmroi && gmroi.amount, 2.5);
  assert.equal(destForInventoryQuestion(gmroi!), "/what-if/inventory/gmroi");

  const gm = parseWhatIfQuestion("What if gross margin improved by 3 points while inventory stayed the same?");
  assert.equal(gm && gm.kind, "inv-gm-points");
  assert.equal(gm && gm.amount, 3);

  const glGm = parseWhatIfQuestion("What if gross margin improved by 2 percentage points?");
  assert.equal(glGm && glGm.kind, "gl-gm-points");

  const demand = parseWhatIfQuestion("What if 12-week demand increased 10%?");
  assert.equal(demand && demand.kind, "inv-demand-pct");
  assert.equal(demand && demand.amount, 10);
  assert.equal(destForInventoryQuestion(demand!), "/what-if/inventory/overview");

  const shorts = {
    kpis: { atRiskSkus: 3, shortValue: 1000, shortQty: 40 },
    worst: [
      { prod: "A", shortQty: 10, shortValue: 400, oh: 2, onPo: 0, inbound: 0, need: 12 },
      { prod: "B", shortQty: 20, shortValue: 500, oh: 1, onPo: 5, inbound: 0, need: 26 },
      { prod: "C", shortQty: 10, shortValue: 100, oh: 0, onPo: 0, inbound: 0, need: 10 },
    ],
  };
  const afterTop = restateInventoryShorts(shorts, { kind: "inv-short-top", amount: 2, hold: "cost" });
  assert.equal(afterTop.worst[0].shortQty, 0);
  assert.equal(afterTop.worst[1].shortQty, 0);
  assert.equal(afterTop.worst[2].shortQty, 10);
  assert.equal(afterTop.kpis.shortValue, 100);
  assert.equal(afterTop.kpis.atRiskSkus, 1);

  const afterPct = restateInventoryShorts(shorts, shortPct!);
  assert.equal(afterPct.kpis.shortValue, 750);
  assert.equal(afterPct.worst[0].shortValue, 300);

  const afterSpend = restateInventoryShorts(shorts, spend!);
  assert.equal(afterSpend.kpis.shortValue, 0);

  const afterReceive = restateInventoryShorts(shorts, receive!);
  assert.equal(afterReceive.worst[1].shortQty, 15);

  const overview = { kpis: { totalValue: 1000, totalOnHand: 50, gmroi: 2, turns: 6 } };
  const afterValue = restateInventoryOverview(overview, value!);
  assert.equal(afterValue.kpis.totalValue, 900);
  assert.equal(afterValue.kpis.gmroi, 2.22);
  assert.equal(afterValue.kpis.turns, 6.67);

  const afterBuy = restateInventoryOverview(overview, spend!);
  assert.equal(afterBuy.kpis.totalValue, 501000);

  const valuePage = { kpis: { totalValue: 1000, totalOnHand: 50, avgWeeklyDemand: 10, peakWeeklyDemand: 20 } };
  const afterValuePage = restateInventoryValue(valuePage, value!);
  assert.equal(afterValuePage.kpis.totalValue, 900);

  const gmroiPage = {
    kpis: { gmroi: 2, turns: 4, gmPct: 0.5, inventoryValue: 650, sales12w: 600, gp12w: 300 },
    topGmroi: [{ prod: "A", revenue12w: 600, gp12w: 300, value: 650, oh: 10 }],
  };
  const afterGmroi = restateInventoryGmroi(gmroiPage, gmroi!);
  assert.equal(afterGmroi.kpis.inventoryValue, 520);
  assert.ok(afterGmroi.kpis.gmroi != null);
  assert.ok(Math.abs(afterGmroi.kpis.gmroi - 2.5) < 0.02);

  const identity = applyWhatIf(1000, 200, top!);
  assert.equal(identity.sales, 1000);
  assert.equal(identity.gp, 200);

  assert.match(read("app/what-if/inventory/overview/page.tsx"), /inventory-dash\/overview\/page/);
  assert.match(read("app/what-if/inventory/value/page.tsx"), /inventory-dash\/value\/page/);
  assert.match(read("app/what-if/inventory/gmroi/page.tsx"), /inventory-dash\/gmroi\/page/);
  assert.match(read("app/what-if/inventory/shorts/page.tsx"), /inventory-dash\/shorts\/page/);
  assert.match(read("app/api/inventory/overview/route.ts"), /restateInventoryOverview/);
  assert.match(read("app/api/inventory/value/route.ts"), /restateInventoryValue/);
  assert.match(read("app/api/inventory/gmroi/route.ts"), /restateInventoryGmroi/);
  assert.match(read("app/api/inventory/lacking/route.ts"), /restateInventoryShorts/);
  assert.match(read("app/lib/useInventoryQuery.ts"), /params.set\("whatIf", whatIf\)/);
  assert.match(read("app/components/WhatIfBanner.tsx"), /\/what-if\/inventory/);
  assert.match(read("app/components/Sidebar.tsx"), /path.indexOf\("\/inventory-dash"\) === 0/);
  assert.doesNotMatch(read("app/lib/nav/tabs.ts"), /path: "\/what-if\/inventory\/mom"/);
});

test("Operations what-if prompts parse, encode, and restate live ops payloads", function () {
  const fill = parseWhatIfQuestion("What if we increased our fill rate to 75%?");
  assert.equal(fill && fill.kind, "ops-fill-target");
  assert.equal(fill && fill.amount, 75);
  assert.equal(destForOperationsQuestion(fill!), "/what-if/operations/overview");
  assert.equal(destForInvoiceQuestion(fill!), null);
  assert.equal(destForInventoryQuestion(fill!), null);
  assert.equal(destForOpenOrderQuestion(fill!), null);
  assert.equal(encodeWhatIf(fill!), "ops-fill-target:75");
  assert.deepEqual(parseWhatIfParam(encodeWhatIf(fill!)), fill);

  const fillFrom = parseWhatIfQuestion("What if we increased our fill rate from 56% to 70%?");
  assert.equal(fillFrom && fillFrom.kind, "ops-fill-target");
  assert.equal(fillFrom && fillFrom.amount, 70);

  const boPct = parseWhatIfQuestion("What if we reduced backorders by 25%?");
  assert.equal(boPct && boPct.kind, "ops-bo-pct");
  assert.equal(boPct && boPct.amount, 25);
  assert.equal(destForOperationsQuestion(boPct!), "/what-if/operations/backorders");

  const cancel = parseWhatIfQuestion("What if we cancel 25% of backorders?");
  assert.equal(cancel && cancel.kind, "oo-cancel-bo");
  assert.equal(destForOperationsQuestion(cancel!), null);

  const older = parseWhatIfQuestion("What if we cleared all backorders older than 180 days?");
  assert.equal(older && older.kind, "ops-bo-older");
  assert.equal(older && older.amount, 180);

  const clearOrders = parseWhatIfQuestion("What if we clear orders older than 90 days?");
  assert.equal(clearOrders && clearOrders.kind, "oo-clear-older");

  const top = parseWhatIfQuestion("What if our top 20 backordered products were fully replenished?");
  assert.equal(top && top.kind, "ops-bo-top");
  assert.equal(top && top.amount, 20);

  const shorts = parseWhatIfQuestion("What if we replenished our 20 highest-value inventory shortages?");
  assert.equal(shorts && shorts.kind, "inv-short-top");
  assert.equal(destForOperationsQuestion(shorts!), null);

  const receive = parseWhatIfQuestion("What if we received all outstanding purchase orders today?");
  assert.equal(receive && receive.kind, "inv-receive-po");

  const writers = parseWhatIfQuestion("What if every writer processed 10% more orders?");
  assert.equal(writers && writers.kind, "ops-writer-pct");
  assert.equal(writers && writers.amount, 10);
  assert.equal(destForOperationsQuestion(writers!), "/what-if/operations/writers");

  const cycle = parseWhatIfQuestion("What if shipping delays over three days were reduced by 50%?");
  assert.equal(cycle && cycle.kind, "ops-cycle-delay");
  assert.equal(cycle && cycle.amount, 50);
  assert.equal(destForOperationsQuestion(cycle!), "/what-if/operations/cycle-times");

  const exceptions = parseWhatIfQuestion("What if we eliminated all warehouse exception SKUs?");
  assert.equal(exceptions && exceptions.kind, "ops-whse-ex");
  assert.equal(destForOperationsQuestion(exceptions!), "/what-if/operations/warehouse");

  const fillStock = parseWhatIfQuestion("What if we maximized fulfillment using inventory already on hand?");
  assert.equal(fillStock && fillStock.kind, "ops-fill-stock");
  assert.equal(destForOperationsQuestion(fillStock!), "/what-if/operations/warehouse");

  const delay = parseWhatIfQuestion("What if we simulate supplier delays?");
  assert.equal(delay && delay.kind, "oo-supplier-delay");
  assert.equal(destForOperationsQuestion(delay!), null);

  const overview = {
    kpis: { fillRate: 0.56, backorderRate: 0.21, ordered: 1000, shipped: 560, boQty: 210 },
    rates: [{ yearmonth: "2026-10", fillPct: 56, bo: 21, invoices: 40 }],
  };
  const afterFill = restateOpsOverview(overview, fill!);
  assert.equal(afterFill.kpis.shipped, 750);
  assert.equal(afterFill.kpis.boQty, 250);
  assert.equal(afterFill.kpis.fillRate, 0.75);
  assert.equal(afterFill.rates[0].fillPct, 75);

  const afterBoPctOverview = restateOpsOverview(overview, boPct!);
  assert.equal(afterBoPctOverview.kpis.boQty, 157.5);
  assert.equal(afterBoPctOverview.kpis.shipped, 612.5);

  const backorders = {
    byWarehouse: [{ warehouse: "1", qtyBo: 80 }],
    byProd: [
      { label: "A", value: 50 },
      { label: "B", value: 30 },
      { label: "C", value: 20 },
    ],
    boByMonth: [{ yearmonth: "2026-10", bo: 21 }],
    openOrders: [
      { orderNum: "1", prod: "A", warehouse: "1", orderAge: 200, qtyBo: 50, openAmt: 500 },
      { orderNum: "2", prod: "B", warehouse: "1", orderAge: 40, qtyBo: 30, openAmt: 300 },
      { orderNum: "3", prod: "C", warehouse: "1", orderAge: 10, qtyBo: 20, openAmt: 200 },
    ],
    totals: { orders: 3, lines: 3, qtyBo: 100, openAmt: 1000, orderAge: 83 },
  };
  const afterBoPct = restateOpsBackorders(backorders, boPct!);
  assert.equal(afterBoPct.totals.qtyBo, 75);
  assert.equal(afterBoPct.openOrders[0].qtyBo, 37.5);

  const afterOlder = restateOpsBackorders(backorders, older!);
  assert.equal(afterOlder.openOrders[0].qtyBo, 0);
  assert.equal(afterOlder.openOrders[1].qtyBo, 30);
  assert.equal(afterOlder.totals.qtyBo, 50);

  const afterTop = restateOpsBackorders(backorders, { kind: "ops-bo-top", amount: 2, hold: "cost" });
  assert.equal(afterTop.byProd[0].value, 0);
  assert.equal(afterTop.byProd[1].value, 0);
  assert.equal(afterTop.byProd[2].value, 20);
  assert.equal(afterTop.totals.qtyBo, 20);

  const writerPage = {
    ordersByWriter: [{ label: "Ann", value: 100 }],
    linesByWriter: [{ label: "Ann", value: 400 }],
    monthly: [{ yearmonth: "2026-10", orders: 100, lines: 400, bo: 2 }],
  };
  const afterWriters = restateOpsWriters(writerPage, writers!);
  assert.equal(afterWriters.ordersByWriter[0].value, 110);
  assert.equal(afterWriters.monthly[0].orders, 110);

  const cyclePage = {
    kpis: { typicalAvg: 5, typicalN: 80, outlierN: 10, sameDayN: 70, datedN: 100, d1to3: 10, d4to7: 12, d8to30: 8, gaugeMax: 30 },
    histogram: [
      { label: "0-3", value: 80 },
      { label: "3-6", value: 10 },
      { label: "6-9", value: 6 },
    ],
    largest: [{ orderNum: "9", days: 7 }],
    outliers: [{ orderNum: "8", days: 40 }],
  };
  const afterCycle = restateOpsCycleTimes(cyclePage, cycle!);
  assert.equal(afterCycle.kpis.d4to7, 6);
  assert.equal(afterCycle.kpis.d8to30, 4);
  assert.equal(afterCycle.kpis.d1to3, 20);
  assert.equal(afterCycle.largest[0].days, 5);
  assert.equal(afterCycle.outliers[0].days, 21.5);
  assert.equal(afterCycle.histogram[0].value, 88);

  const warehouse = {
    kpis: { exceptionSkus: 3, fillFromStock: 0.088, agedShort: 2 },
    exceptions: [
      { prod: "A", avail: 10, shortQty: 4, bo: 4 },
      { prod: "B", avail: 0, shortQty: 8, bo: 8 },
      { prod: "C", avail: 2, shortQty: 2, bo: 2 },
    ],
    totalExceptions: 3,
    aging: [{ orderNum: "1", orderAge: 200 }],
  };
  const afterEx = restateOpsWarehouse(warehouse, exceptions!);
  assert.equal(afterEx.kpis.exceptionSkus, 0);
  assert.equal(afterEx.exceptions.length, 0);
  assert.equal(afterEx.kpis.fillFromStock, 1);

  const afterStock = restateOpsWarehouse(warehouse, fillStock!);
  assert.equal(afterStock.exceptions.length, 1);
  assert.equal(afterStock.exceptions[0].prod, "B");
  assert.equal(afterStock.kpis.exceptionSkus, 1);

  const identity = applyWhatIf(1000, 200, fill!);
  assert.equal(identity.sales, 1000);
  assert.equal(identity.gp, 200);

  assert.match(read("app/what-if/operations/overview/page.tsx"), /operations-dash\/overview\/page/);
  assert.match(read("app/what-if/operations/backorders/page.tsx"), /operations-dash\/backorders\/page/);
  assert.match(read("app/what-if/operations/writers/page.tsx"), /operations-dash\/writers\/page/);
  assert.match(read("app/what-if/operations/cycle-times/page.tsx"), /operations-dash\/cycle-times\/page/);
  assert.match(read("app/what-if/operations/warehouse/page.tsx"), /operations-dash\/warehouse\/page/);
  assert.match(read("app/api/ops/overview/route.ts"), /restateOpsOverview/);
  assert.match(read("app/api/ops/overview/core/route.ts"), /restateOpsOverview/);
  assert.match(read("app/api/ops/backorders/route.ts"), /restateOpsBackorders/);
  assert.match(read("app/api/ops/writers/route.ts"), /restateOpsWriters/);
  assert.match(read("app/api/ops/cycle-times/route.ts"), /restateOpsCycleTimes/);
  assert.match(read("app/api/ops/warehouse/route.ts"), /restateOpsWarehouse/);
  assert.match(read("app/api/ops/warehouse/core/route.ts"), /restateOpsWarehouse/);
  assert.match(read("app/lib/useOpsQuery.ts"), /params.set\("whatIf", whatIf\)/);
  assert.match(read("app/components/WhatIfBanner.tsx"), /\/what-if\/operations/);
  assert.match(read("app/components/Sidebar.tsx"), /path.indexOf\("\/operations-dash"\) === 0/);
  assert.match(read("app/lib/nav/tabs.ts"), /"\/api\/ops"/);
});

test("Purchasing what-if prompts parse, encode, and restate live PO payloads", function () {
  const openPct = parseWhatIfQuestion("What if we reduced open purchase orders by 20%?");
  assert.equal(openPct && openPct.kind, "po-open-pct");
  assert.equal(openPct && openPct.amount, 20);
  assert.equal(destForPurchasingQuestion(openPct!), "/what-if/purchasing/open-pos");
  assert.equal(destForInvoiceQuestion(openPct!), null);
  assert.equal(destForInventoryQuestion(openPct!), null);
  assert.equal(destForOperationsQuestion(openPct!), null);
  assert.equal(destForOpenOrderQuestion(openPct!), null);
  assert.equal(encodeWhatIf(openPct!), "po-open-pct:20");
  assert.deepEqual(parseWhatIfParam(encodeWhatIf(openPct!)), openPct);

  const commit = parseWhatIfQuestion("What if we reduced purchasing commitments by $500,000?");
  assert.equal(commit && commit.kind, "po-commit-amt");
  assert.equal(commit && commit.amount, 500000);
  assert.equal(destForPurchasingQuestion(commit!), "/what-if/purchasing/open-pos");

  const outstanding = parseWhatIfQuestion("What if we reduced outstanding purchase orders by $500,000?");
  assert.equal(outstanding && outstanding.kind, "po-commit-amt");
  assert.equal(outstanding && outstanding.amount, 500000);

  const older = parseWhatIfQuestion("What if we eliminated all purchase orders older than 180 days that are no longer needed?");
  assert.equal(older && older.kind, "po-older");
  assert.equal(older && older.amount, 180);
  assert.equal(destForPurchasingQuestion(older!), "/what-if/purchasing/open-pos");

  const topPrice = parseWhatIfQuestion("What if we negotiated 5% lower prices from our top five vendors?");
  assert.equal(topPrice && topPrice.kind, "po-top-price");
  assert.equal(topPrice && topPrice.amount, 5);
  assert.equal(destForPurchasingQuestion(topPrice!), "/what-if/purchasing/vendors");

  const delay = parseWhatIfQuestion("What if our largest supplier delayed deliveries by 14 days?");
  assert.equal(delay && delay.kind, "po-delay-days");
  assert.equal(delay && delay.amount, 14);
  assert.equal(destForPurchasingQuestion(delay!), "/what-if/purchasing/late-inbound");
  assert.equal(destForOpenOrderQuestion(delay!), null);

  const simulate = parseWhatIfQuestion("What if we simulate supplier delays?");
  assert.equal(simulate && simulate.kind, "oo-supplier-delay");
  assert.equal(destForPurchasingQuestion(simulate!), null);

  const receiveAll = parseWhatIfQuestion("What if we received all outstanding purchase orders today?");
  assert.equal(receiveAll && receiveAll.kind, "inv-receive-po");
  assert.equal(destForPurchasingQuestion(receiveAll!), null);
  assert.equal(destForInventoryQuestion(receiveAll!), "/what-if/inventory/shorts");

  const receivePct = parseWhatIfQuestion("What if we received 50% of our outstanding purchase order quantities?");
  assert.equal(receivePct && receivePct.kind, "po-receive-pct");
  assert.equal(receivePct && receivePct.amount, 50);
  assert.equal(destForPurchasingQuestion(receivePct!), "/what-if/purchasing/overview");

  const activity = parseWhatIfQuestion("What if we increased monthly purchasing activity by 20%?");
  assert.equal(activity && activity.kind, "po-activity-pct");
  assert.equal(activity && activity.amount, 20);
  assert.equal(destForPurchasingQuestion(activity!), "/what-if/purchasing/overview");

  const activityDown = parseWhatIfQuestion("What if we reduced monthly purchasing activity by 15%?");
  assert.equal(activityDown && activityDown.kind, "po-activity-pct");
  assert.equal(activityDown && activityDown.amount, -15);

  const noPromise = parseWhatIfQuestion("What if we eliminated all purchase orders without promised delivery dates?");
  assert.equal(noPromise && noPromise.kind, "po-no-promise");
  assert.equal(destForPurchasingQuestion(noPromise!), "/what-if/purchasing/late-inbound");

  const budget = parseWhatIfQuestion("What if we optimized a $1 million purchasing budget to maximize orders fulfilled?");
  assert.notEqual(budget && budget.kind, "po-commit-amt");
  assert.notEqual(budget && budget.kind, "po-open-pct");

  const shortages = parseWhatIfQuestion("What if we redirected purchasing to eliminate our largest inventory shortages?");
  assert.notEqual(shortages && shortages.kind, "po-open-pct");
  assert.notEqual(shortages && shortages.kind, "po-commit-amt");

  const overview = {
    kpis: { openPoCount: 10, openPoValue: 1000, orderedValueYtd: 4000, receivedValueYtd: 2000 },
    topVendors: [
      { label: "Acme", value: 400, count: 4 },
      { label: "Beta", value: 300, count: 3 },
      { label: "Gamma", value: 200, count: 2 },
    ],
    monthly: [{ yearmonth: "2026-10", ordered: 500, received: 200 }],
  };
  const afterOpen = restatePurchasingOverview(overview, openPct!);
  assert.equal(afterOpen.kpis.openPoValue, 800);
  assert.equal(afterOpen.kpis.openPoCount, 8);
  assert.equal(afterOpen.topVendors[0].value, 320);

  const afterCommit = restatePurchasingOverview(overview, commit!);
  assert.equal(afterCommit.kpis.openPoValue, 0);

  const afterReceive = restatePurchasingOverview(overview, receivePct!);
  assert.equal(afterReceive.kpis.openPoValue, 500);
  assert.equal(afterReceive.kpis.receivedValueYtd, 2500);

  const afterActivity = restatePurchasingOverview(overview, activity!);
  assert.equal(afterActivity.kpis.orderedValueYtd, 4800);
  assert.equal(afterActivity.monthly[0].ordered, 600);

  const afterPrice = restatePurchasingOverview(overview, topPrice!);
  assert.equal(afterPrice.topVendors[0].value, 380);
  assert.equal(afterPrice.topVendors[1].value, 285);
  assert.equal(afterPrice.kpis.openPoValue, 955);

  const openPos = {
    rows: [
      { poNum: "1", vendor: "Acme", openValue: 400, totalValue: 400, ageDays: 200, dueDate: "2026-01-01" },
      { poNum: "2", vendor: "Beta", openValue: 300, totalValue: 300, ageDays: 40, dueDate: "2026-11-01" },
      { poNum: "3", vendor: "Gamma", openValue: 200, totalValue: 200, ageDays: 10, dueDate: "2026-11-20" },
    ],
    totals: { matching: 3, loaded: 3, openValue: 900, poCount: 3 },
  };
  const afterOpenRows = restatePurchasingOpenPos(openPos, openPct!);
  assert.equal(afterOpenRows.rows[0].openValue, 320);
  assert.equal(afterOpenRows.totals.openValue, 720);

  const afterOlder = restatePurchasingOpenPos(openPos, older!);
  assert.equal(afterOlder.rows[0].openValue, 0);
  assert.equal(afterOlder.rows[1].openValue, 300);
  assert.equal(afterOlder.totals.openValue, 500);

  const afterCommitRows = restatePurchasingOpenPos(openPos, { kind: "po-commit-amt", amount: 500, hold: "cost" });
  assert.equal(afterCommitRows.rows[0].openValue, 0);
  assert.equal(afterCommitRows.rows[1].openValue, 200);
  assert.equal(afterCommitRows.totals.openValue, 400);

  const afterDelayRows = restatePurchasingOpenPos(openPos, delay!);
  assert.equal(afterDelayRows.rows[0].dueDate, "2026-01-15");
  assert.equal(afterDelayRows.rows[0].ageDays, 214);
  assert.equal(afterDelayRows.rows[1].dueDate, "2026-11-01");

  const vendors = {
    rows: [
      { vendor: "Acme", openCount: 4, openValue: 400, orderedYtd: 1000, avgLeadDays: 20, overdueOpens: 1 },
      { vendor: "Beta", openCount: 3, openValue: 300, orderedYtd: 800, avgLeadDays: 12, overdueOpens: 0 },
    ],
  };
  const afterVendorPrice = restatePurchasingVendors(vendors, topPrice!);
  assert.equal(afterVendorPrice.rows[0].openValue, 380);
  assert.equal(afterVendorPrice.rows[0].orderedYtd, 950);

  const afterVendorDelay = restatePurchasingVendors(vendors, delay!);
  assert.equal(afterVendorDelay.rows[0].avgLeadDays, 34);
  assert.equal(afterVendorDelay.rows[0].overdueOpens, 5);

  const receipts = {
    kpis: { ytdValue: 2000, mtdValue: 200 },
    monthly: [{ yearmonth: "2026-10", received: 200 }],
  };
  const afterReceipts = restatePurchasingReceipts(receipts, activity!);
  assert.equal(afterReceipts.kpis.ytdValue, 2400);
  assert.equal(afterReceipts.monthly[0].received, 240);
  assert.equal(restatePurchasingReceipts(receipts, receivePct!).kpis.ytdValue, 2000);

  const late = {
    rows: [
      { poNum: "1", vendor: "Acme", dueDate: "2026-01-01", whyLate: "Past promise", openValue: 400, ageDays: 200 },
      { poNum: "2", vendor: "Beta", dueDate: "", whyLate: "No promise date", openValue: 300, ageDays: 40 },
    ],
    totals: { matching: 2, loaded: 2, openValue: 700, poCount: 2, pastPromise: 1, agedNoDue: 1 },
  };
  const afterNoPromise = restatePurchasingLate(late, noPromise!);
  assert.equal(afterNoPromise.rows.length, 1);
  assert.equal(afterNoPromise.rows[0].poNum, "1");
  assert.equal(afterNoPromise.totals.agedNoDue, 0);

  const afterLateOlder = restatePurchasingLate(late, older!);
  assert.equal(afterLateOlder.rows.length, 1);
  assert.equal(afterLateOlder.rows[0].poNum, "2");

  const afterLateDelay = restatePurchasingLate(late, delay!);
  assert.equal(afterLateDelay.rows[0].dueDate, "2026-01-15");
  assert.equal(afterLateDelay.rows[0].whyLate, "Past promise");

  const identity = applyWhatIf(1000, 200, openPct!);
  assert.equal(identity.sales, 1000);
  assert.equal(identity.gp, 200);

  assert.match(read("app/what-if/purchasing/overview/page.tsx"), /purchasing-dash\/overview\/page/);
  assert.match(read("app/what-if/purchasing/open-pos/page.tsx"), /purchasing-dash\/open-pos\/page/);
  assert.match(read("app/what-if/purchasing/receipts/page.tsx"), /purchasing-dash\/receipts\/page/);
  assert.match(read("app/what-if/purchasing/vendors/page.tsx"), /purchasing-dash\/vendors\/page/);
  assert.match(read("app/what-if/purchasing/late-inbound/page.tsx"), /purchasing-dash\/late-inbound\/page/);
  assert.match(read("app/api/purchasing/overview/route.ts"), /restatePurchasingOverview/);
  assert.match(read("app/api/purchasing/overview/core/route.ts"), /restatePurchasingOverview/);
  assert.match(read("app/api/purchasing/open-pos/route.ts"), /restatePurchasingOpenPos/);
  assert.match(read("app/api/purchasing/receipts/route.ts"), /restatePurchasingReceipts/);
  assert.match(read("app/api/purchasing/vendors/route.ts"), /restatePurchasingVendors/);
  assert.match(read("app/api/purchasing/late-inbound/route.ts"), /restatePurchasingLate/);
  assert.match(read("app/lib/usePurchasingQuery.ts"), /params.set\("whatIf", whatIf\)/);
  assert.match(read("app/components/WhatIfBanner.tsx"), /\/what-if\/purchasing/);
  assert.match(read("app/components/Sidebar.tsx"), /path.indexOf\("\/purchasing-dash"\) === 0/);
  assert.match(read("app/lib/nav/tabs.ts"), /"\/api\/purchasing"/);
});
