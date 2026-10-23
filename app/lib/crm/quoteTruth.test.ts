import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TenantAuthError } from "../auth/sessionTenant";
import { EMPTY_TENANT_SCOPE } from "../tenant-scope";
import { asCrmQuote, customerJoinSql } from "./quoteTruth";
import {
  deriveQuoteStatus,
  mapWarehouseQuote,
  parseInformDate,
  parseInformMoney,
  parseQuoteStatusFilter,
  positionStatusLetter,
  warehouseQuoteMatchesQuery,
} from "./quoteTruthModel";

const here = dirname(fileURLToPath(import.meta.url));

test("converted table wins over all_status E and other letters", function () {
  assert.equal(deriveQuoteStatus({ converted: true, allStatus: "Q,E,V" }), "converted");
  assert.equal(deriveQuoteStatus({ converted: true, allStatus: "" }), "converted");
  assert.equal(deriveQuoteStatus({ converted: false, allStatus: "Q,E,V" }), "expired");
  assert.equal(deriveQuoteStatus({ converted: false, allStatus: "Q,V" }), "open");
  assert.equal(deriveQuoteStatus({ converted: false, allStatus: "" }), "open");
  assert.equal(positionStatusLetter("Q,E,V", "E"), true);
  assert.equal(positionStatusLetter("Q,e,V", "E"), false);
  assert.equal(parseQuoteStatusFilter("Converted"), "converted");
  assert.equal(parseQuoteStatusFilter("nope"), "");
});

test("Inform money and MM/DD/YYYY dates parse for quote dollars", function () {
  assert.equal(parseInformMoney("1,482.80"), 1482.8);
  assert.equal(parseInformMoney("13.00"), 13);
  assert.equal(parseInformMoney(""), null);
  assert.equal(parseInformDate("01/02/2025"), "2025-01-02");
  assert.equal(parseInformDate("2025-01-09"), "2025-01-09");
});

test("warehouse quote maps cust_num onto existing customer and SO deep-link", function () {
  const quote = mapWarehouseQuote({
    quote_number: "Q057475",
    cust_num: "0005502",
    cust_name: "S&E SUPPLIES INC",
    nte_customer_id: "cust-uuid",
    account_name: "S&E SUPPLIES INC",
    ord_val: "1482.80",
    mdse_tot: "1,482.80",
    gp: "192.80",
    gp_2: "13.00",
    tax_amt: "0",
    freight: "0",
    misc_charge_amt: "0",
    all_status: "Q,V",
    converted: true,
    so_order_num: "361064",
    converted_entry_date: "01/02/2025",
    quote_date: "01/02/2025",
    exp_date: "01/09/2025",
  });
  assert.ok(quote);
  assert.equal(quote && quote.status, "converted");
  assert.equal(quote && quote.amount, 1482.8);
  assert.equal(quote && quote.dollars.gp, 192.8);
  assert.equal(quote && Object.prototype.hasOwnProperty.call(quote.dollars, "gp2"), false);
  assert.equal(quote && Object.prototype.hasOwnProperty.call(quote.dollars, "gp_2"), false);
  const published = quote && asCrmQuote(quote);
  assert.ok(published && published.dollars);
  assert.equal(published && Object.prototype.hasOwnProperty.call(published.dollars, "gp2"), false);
  assert.doesNotMatch(JSON.stringify(published && published.dollars), /gp2|gp_2|gp_pct|commission/i);
  assert.equal(quote && quote.custNum, "0005502");
  assert.equal(quote && quote.nteCustomerId, "cust-uuid");
  assert.equal(quote && quote.href, "/crm/quotes/Q057475");
  assert.equal(quote && quote.soHref, "/crm/orders/361064");
  assert.equal(quote && quote.accountHref, "/crm/accounts/cust-uuid");
  assert.equal(quote && warehouseQuoteMatchesQuery(quote, "361064"), true);
  assert.equal(quote && warehouseQuoteMatchesQuery(quote, "0005502"), true);
  assert.equal(quote && quote.daysToConvert, 0);
  assert.equal(quote && quote.soAmount, null);
});

test("quote truth reader uses nte_* warehouse tables and ignores empty uuid quotes_*", function () {
  const src = readFileSync(join(here, "quoteTruth.ts"), "utf8");
  assert.match(src, /public\.nte_quotes_h/);
  assert.match(src, /public\.nte_quotes_d/);
  assert.match(src, /public\.nte_quotes_converted/);
  assert.match(src, /public\.nte_so_h/);
  assert.match(src, /public\.nte_so_d/);
  assert.match(src, /TRIM\(h\.cust_num\)/);
  assert.match(src, /position\('E' in COALESCE\(h\.all_status/);
  assert.match(src, /quotes_header/);
  assert.doesNotMatch(src, /FROM public\.quotes_header/);
  assert.doesNotMatch(src, /FROM public\.quotes_converted/);
  assert.doesNotMatch(src, /FROM public\.quotes_detail/);
  assert.doesNotMatch(src, /CREATE TABLE/i);
  assert.doesNotMatch(src, /ALTER TABLE/i);
  assert.doesNotMatch(src, /ADD COLUMN/i);
  assert.doesNotMatch(src, /moneySql\("gp_2"/);
  assert.doesNotMatch(src, /soMoneySql\("gp_pct"/);
  assert.match(src, /warehouseBookWhere/);
  assert.match(src, /warehouseOwnerWhere/);
  assert.match(src, /warehouseQuoteWhere/);
  assert.match(src, /crmScopeSeesAll/);
  assert.match(src, /h\.cust_num/);
  assert.match(src, /DISTINCT ON \(LOWER\(TRIM\(c\./);
  assert.match(src, /c\.cust_key = LOWER\(TRIM\(h\.cust_num\)\)/);
  assert.doesNotMatch(src, /keys\.join\(" OR "\)/);
  assert.match(src, /skipSummary/);
  assert.match(src, /PERCENTILE_CONT\(0\.5\)/);
  assert.match(src, /soValueJoin/);
  assert.match(src, /conversion: true/);
  assert.match(src, /if \(!matchers\.length\) throw new TenantAuthError\(403, EMPTY_TENANT_SCOPE\)/);
});

test("quote customer join is scoped to allowed tenants and fails closed when empty", function () {
  const cust = {
    id: "id",
    name: "name",
    accountNumber: "account_number",
    informCustomerId: "cust_num",
    tenantId: "tenant_id",
  };
  const params: unknown[] = [];
  const sql = customerJoinSql(cust, ["yb", "57baba9b-11f3-4fb2-af43-a0354a48421b"], params);
  assert.match(sql, /"tenant_id"/);
  assert.match(sql, /IN \(/);
  assert.deepEqual(params, ["yb", "57baba9b-11f3-4fb2-af43-a0354a48421b"]);
  assert.throws(
    function () {
      customerJoinSql(cust, [], []);
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.status === 403 && e.message === EMPTY_TENANT_SCOPE;
    }
  );
});

test("CRM quotes UI is status+$ only — no commission or GP %", function () {
  const quotesTable = readFileSync(join(here, "../../crm/quotes/QuotesTable.tsx"), "utf8");
  const quoteDetail = readFileSync(join(here, "../../crm/quotes/[id]/page.tsx"), "utf8");
  const orderDetail = readFileSync(join(here, "../../crm/orders/[id]/page.tsx"), "utf8");
  const model = readFileSync(join(here, "quoteTruthModel.ts"), "utf8");
  const crmUi = quotesTable + quoteDetail + orderDetail;
  assert.match(quotesTable, />Status</);
  assert.match(quotesTable, />\$</);
  assert.doesNotMatch(quotesTable, />GP</);
  assert.doesNotMatch(crmUi, /commission/i);
  assert.doesNotMatch(crmUi, /GP %/);
  assert.doesNotMatch(crmUi, /GP \//);
  assert.doesNotMatch(crmUi, /gp2|gp_2|gp_pct|gpPct/);
  assert.doesNotMatch(model, /gp2:/);
  assert.match(model, /Never map gp_2/);
});
