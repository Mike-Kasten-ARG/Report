import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nyToday } from "../collections/aging";
import { TenantAuthError } from "../auth/sessionTenant";
import { EMPTY_TENANT_SCOPE } from "../tenant-scope";
import { asCrmQuote, customerJoinSql, quoteHeaderSelect, resetQuoteTruthCustomerJoinForTests } from "./quoteTruth";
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

test("deriveQuoteStatus: converted wins, then exp_date before NY today, else open", function () {
  const now = new Date("2026-11-10T17:00:00.000Z");
  assert.equal(
    deriveQuoteStatus({ converted: true, allStatus: "Q,F,V", expDate: "01/07/2025", now: now }),
    "converted"
  );
  assert.equal(
    deriveQuoteStatus({ converted: true, allStatus: "Q,E,V", expDate: "01/07/2025", now: now }),
    "converted"
  );
  assert.equal(
    deriveQuoteStatus({ converted: false, allStatus: "Q,E,V", expDate: "12/31/2099", now: now }),
    "open"
  );
  assert.equal(
    deriveQuoteStatus({ converted: false, allStatus: "Q,E,V", expDate: "01/07/2025", now: now }),
    "expired"
  );
  assert.equal(
    deriveQuoteStatus({ converted: false, allStatus: "Q,F,V", expDate: "01/07/2025", now: now }),
    "expired"
  );
  assert.equal(
    deriveQuoteStatus({ converted: false, allStatus: "Q,V", expDate: "12/31/2099", now: now }),
    "open"
  );
  assert.equal(deriveQuoteStatus({ converted: false, allStatus: "Q,V", now: now }), "open");
  assert.equal(deriveQuoteStatus({ converted: false, allStatus: "", now: now }), "open");
  const q057464 = mapWarehouseQuote({
    quote_number: "Q057464",
    all_status: "Q,F,V",
    exp_date: "01/07/2025",
    converted: false,
  });
  assert.ok(q057464);
  assert.equal(q057464 && q057464.status, "expired");
  assert.equal(positionStatusLetter("Q,E,V", "E"), true);
  assert.equal(positionStatusLetter("Q,e,V", "E"), false);
  assert.equal(parseQuoteStatusFilter("Converted"), "converted");
  assert.equal(parseQuoteStatusFilter("nope"), "");
});

test("a quote expiring today is still open at 7:30 PM ET", function () {
  const after7pmEt = new Date("2026-11-11T00:30:00.000Z");
  assert.equal(after7pmEt.toISOString().slice(0, 10), "2026-11-11");
  assert.equal(nyToday(after7pmEt), "2026-11-10");
  assert.equal(
    deriveQuoteStatus({ converted: false, allStatus: "Q,V", expDate: "11/10/2026", now: after7pmEt }),
    "open"
  );
  assert.equal(
    deriveQuoteStatus({ converted: false, allStatus: "Q,V", expDate: "2026-11-10", now: after7pmEt }),
    "open"
  );
  assert.equal(
    deriveQuoteStatus({ converted: false, allStatus: "Q,V", expDate: "11/09/2026", now: after7pmEt }),
    "expired"
  );
});

test("Inform money and MM/DD/YYYY dates parse for quote dollars", function () {
  assert.equal(parseInformMoney("1,482.80"), 1482.8);
  assert.equal(parseInformMoney("13.00"), 13);
  assert.equal(parseInformMoney(""), null);
  assert.equal(parseInformDate("01/02/2025"), "2025-01-02");
  assert.equal(parseInformDate("2025-01-09"), "2025-01-09");
  assert.equal(parseInformDate(""), "");
  assert.equal(parseInformDate("02/31/2026"), "");
  assert.equal(parseInformDate("13/40/2025"), "");
  assert.equal(parseInformDate("2026-02-31"), "");
  assert.equal(parseInformDate("0000-01-01"), "");
  assert.equal(parseInformDate("01/01/0000"), "");
  assert.equal(parseInformDate("12/31/99"), "2099-12-31");
  assert.equal(parseInformDate("2/30/2024"), "");
  assert.equal(parseInformDate("02/29/01"), "");
  assert.equal(parseInformDate("04/31/00"), "");
  assert.equal(parseInformDate("02/29/25"), "");
  assert.equal(parseInformDate("02/29/24"), "2024-02-29");
  assert.equal(parseInformDate("12-31-99"), "");
  assert.equal(parseInformDate("02-31-2026"), "");
  assert.equal(parseInformDate("0050-01-01"), "0050-01-01");
  assert.equal(parseInformDate("01/01/10000"), "");
  assert.equal(parseInformDate("\t01/07/2025"), "");
  assert.equal(parseInformDate("01/07/2025\t"), "");
  assert.equal(parseInformDate("\n01/07/2025"), "");
  assert.equal(parseInformDate("01/07/2025\n"), "");
  assert.equal(parseInformDate("\t12/31/2099"), "");
  assert.equal(parseInformDate("12/31/2099\t"), "");
  assert.equal(parseInformDate("\n12/31/2099"), "");
  assert.equal(parseInformDate("12/31/2099\n"), "");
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
  assert.doesNotMatch(src, /position\('E' in COALESCE\(h\.all_status/);
  assert.match(src, /NY_TODAY_SQL/);
  assert.match(src, /from "\.\.\/years"/);
  assert.doesNotMatch(src, /CURRENT_DATE/);
  assert.doesNotMatch(src, /quoteDashboardStatus/);
  const modelSrc = readFileSync(join(here, "quoteTruthModel.ts"), "utf8");
  assert.match(modelSrc, /nyToday/);
  assert.match(modelSrc, /collections\/aging/);
  assert.doesNotMatch(modelSrc, /toISOString\(\)\.slice\(0,\s*10\)/);
  assert.doesNotMatch(modelSrc, /parseDateField/);
  assert.match(modelSrc, /setUTCFullYear/);
  assert.match(modelSrc, /\(\\d\{2\}\|\\d\{4\}\)\$/);
  assert.match(modelSrc, /replace\(\/\^ \+\| \+\$\/g/);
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
  assert.match(src, /scopedCustomerJoin/);
  assert.match(src, /usableCustomerJoin/);
  assert.match(src, /no tenant column; skipping customer join/);
  assert.match(src, /if \(nteCustomerId && !cust\)/);
  assert.doesNotMatch(src, /cust\.tenantId \? " WHERE " \+ tenantIn/);
  assert.doesNotMatch(src, /tenant = cust\.tenantId \?/);
  assert.doesNotMatch(src, /const tenantCol = scoped\.tenantId;\s*if \(!tenantCol\) return ""/);
});

const scopedCust = {
  id: "id",
  name: "name",
  accountNumber: "account_number",
  informCustomerId: "cust_num",
  tenantId: "tenant_id",
};

const unscopedCust = {
  id: "id",
  name: "name",
  accountNumber: "account_number",
  informCustomerId: "cust_num",
  tenantId: null,
};

test("quote customer join is scoped to allowed tenants and fails closed when empty", function () {
  const params: unknown[] = [];
  const sql = customerJoinSql(scopedCust, ["yb", "57baba9b-11f3-4fb2-af43-a0354a48421b"], params);
  assert.match(sql, /"tenant_id"/);
  assert.match(sql, /IN \(/);
  assert.match(sql, /FROM public\.nte_customer c WHERE /);
  assert.deepEqual(params, ["yb", "57baba9b-11f3-4fb2-af43-a0354a48421b"]);
  const header = quoteHeaderSelect(scopedCust);
  assert.match(header, /c\."id"::text AS nte_customer_id/);
  assert.throws(
    function () {
      customerJoinSql(scopedCust, [], []);
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.status === 403 && e.message === EMPTY_TENANT_SCOPE;
    }
  );
});

test("missing nte_customer tenant column drops the join and returns NULL customer fields", function () {
  resetQuoteTruthCustomerJoinForTests();
  const warnings: string[] = [];
  const orig = console.warn;
  console.warn = function (message?: unknown) {
    warnings.push(String(message == null ? "" : message));
  };
  try {
    const params: unknown[] = ["already"];
    const sql = customerJoinSql(unscopedCust, ["bf", "22222222-2222-2222-2222-222222222222"], params);
    assert.equal(sql, "");
    assert.deepEqual(params, ["already"]);
    assert.doesNotMatch(sql, /nte_customer/);
    assert.doesNotMatch(sql, /LEFT JOIN/);
    assert.doesNotMatch(sql, /DISTINCT ON/);

    const again = customerJoinSql(unscopedCust, ["bf", "22222222-2222-2222-2222-222222222222"], []);
    assert.equal(again, "");
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /\[quoteTruth\] nte_customer has no tenant column; skipping customer join/);
    assert.doesNotMatch(warnings[0], /0005502|cust-uuid|@|bf-1001|S&E/);

    const header = quoteHeaderSelect(unscopedCust);
    assert.match(header, /NULL::text AS nte_customer_id/);
    assert.doesNotMatch(header, /c\."id"/);
    assert.doesNotMatch(header, /c\."name"/);
    assert.match(header, /NULLIF\(TRIM\(h\.cust_name\), ''\)/);

    const quote = mapWarehouseQuote({
      quote_number: "Q057475",
      cust_num: "0005502",
      cust_name: "S&E SUPPLIES INC",
      nte_customer_id: null,
      account_name: "S&E SUPPLIES INC",
      ord_val: "1482.80",
      all_status: "Q,V",
      converted: false,
    });
    assert.ok(quote);
    assert.equal(quote && quote.nteCustomerId, "");
    assert.equal(quote && quote.custNum, "0005502");
    assert.equal(quote && quote.accountName, "S&E SUPPLIES INC");
    const published = quote && asCrmQuote(quote);
    assert.equal(published && published.nteCustomerId, "");
    assert.doesNotMatch(published && published.accountHref ? published.accountHref : "", /\/crm\/accounts\/.+/);
  } finally {
    console.warn = orig;
    resetQuoteTruthCustomerJoinForTests();
  }
});

test("customer-field selects stay gated the same way as the join when the join key is missing", function () {
  const noKeyCust = {
    id: "id",
    name: "name",
    accountNumber: null as string | null,
    informCustomerId: null as string | null,
    tenantId: "tenant_id",
  };
  const sql = customerJoinSql(noKeyCust, ["bf"], []);
  assert.equal(sql, "");
  const header = quoteHeaderSelect(noKeyCust);
  assert.match(header, /NULL::text AS nte_customer_id/);
  assert.doesNotMatch(header, /c\."id"/);
  assert.doesNotMatch(header, /c\."name"/);
});

test("cross-tenant cust_num cannot attach because the customer subquery is tenant-filtered", function () {
  const bfId = "22222222-2222-2222-2222-222222222222";
  const ybId = "57baba9b-11f3-4fb2-af43-a0354a48421b";
  const params: unknown[] = [];
  const sql = customerJoinSql(scopedCust, [bfId, "bf"], params);
  assert.match(sql, /FROM public\.nte_customer c WHERE /);
  assert.match(sql, /TRIM\(c\."tenant_id"::text\) IN \(/);
  assert.deepEqual(params, [bfId, "bf"]);
  assert.equal(params.indexOf(ybId), -1);
  assert.doesNotMatch(sql, /FROM public\.nte_customer c ORDER BY/);
  // DISTINCT ON is per cust_key inside the tenant WHERE, so a YB row with the
  // same cust_num never enters the join set for a BF caller.
  assert.match(sql, /DISTINCT ON \(LOWER\(TRIM\(c\."cust_num"::text\)\)\)/);
});

test("CRM quotes UI is status+$ only — no commission or GP %", function () {
  const quotesTable = readFileSync(join(here, "../../crm/quotes/QuotesTable.tsx"), "utf8");
  const quoteDetail = readFileSync(join(here, "../../crm/quotes/[id]/page.tsx"), "utf8");
  const orderDetail = readFileSync(join(here, "../../crm/orders/[id]/page.tsx"), "utf8");
  const model = readFileSync(join(here, "quoteTruthModel.ts"), "utf8");
  const crmUi = quotesTable + quoteDetail + orderDetail;
  assert.match(quotesTable, />Status</);
  assert.match(quotesTable, />\$</);
  assert.match(quoteDetail, /deriveQuoteStatus/);
  assert.match(quoteDetail, /statusLabel/);
  assert.doesNotMatch(quotesTable, />GP</);
  assert.doesNotMatch(crmUi, /commission/i);
  assert.doesNotMatch(crmUi, /GP %/);
  assert.doesNotMatch(crmUi, /GP \//);
  assert.doesNotMatch(crmUi, /gp2|gp_2|gp_pct|gpPct/);
  assert.doesNotMatch(model, /gp2:/);
  assert.match(model, /Never map gp_2/);
});
