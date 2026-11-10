import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyDollarRecon,
  classifyGlBooksVariance,
  classifyStatementBooksVariance,
  displayDollarDiffLabel,
  dollarDiff,
  dollarReconStatusLabel,
  formatDollarControl,
  formatVariancePct,
  glBooksStatusLabel,
  glBooksVariance,
  glStatementOf,
  informMoneyExpr,
  loadImportDollarRecon,
  moneyToCents,
  summarizeDollarRecon,
  type DollarReconRow,
} from "./importDollarRecon";
import { tablesByName, type ImportHealthQueryFn } from "./importHealth";
import type { SchemaColumn } from "./dataFreshness";

function schemaFrom(rows: { table: string; name: string }[]) {
  const columns: SchemaColumn[] = [];
  const tableNames: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < rows.length; i++) {
    columns.push({ table: rows[i].table, name: rows[i].name, dataType: "text" });
    if (!seen[rows[i].table]) {
      seen[rows[i].table] = true;
      tableNames.push(rows[i].table);
    }
  }
  return { tableNames: tableNames, columns: columns, byTable: tablesByName(columns) };
}

const FULL_SCHEMA = schemaFrom([
  { table: "nte_invoice_h", name: "invoice_num" },
  { table: "nte_invoice_h", name: "tenant_id" },
  { table: "nte_invoice_h", name: "inv_amount" },
  { table: "nte_invoice_h", name: "mdse_amt" },
  { table: "nte_invoice_h", name: "tax_amt" },
  { table: "nte_invoice_h", name: "frt" },
  { table: "nte_invoice_h", name: "misc_chg" },
  { table: "nte_invoice_h", name: "inv_net_cost" },
  { table: "nte_invoice_h", name: "inv_net_gp_dollar" },
  { table: "nte_invoice_d", name: "INVOICE#" },
  { table: "nte_invoice_d", name: "tenant_id" },
  { table: "nte_invoice_d", name: "LINE.EXT" },
  { table: "nte_invoice_d", name: "COST.EXT" },
  { table: "nte_accounting_open_ar", name: "invoice_num" },
  { table: "nte_accounting_open_ar", name: "balance" },
  { table: "nte_accounting_open_ar", name: "tenant_id" },
  { table: "nte_accounting_open_ap", name: "invoice_num" },
  { table: "nte_accounting_open_ap", name: "balance" },
  { table: "nte_accounting_open_ap", name: "tenant_id" },
  { table: "nte_inventory_value", name: "prod_num" },
  { table: "nte_inventory_value", name: "01_stock_value" },
  { table: "nte_inventory_value", name: "01_oh" },
  { table: "nte_inventory_value", name: "tenant_id" },
  { table: "nte_so_h", name: "order_num" },
  { table: "nte_so_h", name: "open_amt" },
  { table: "nte_so_h", name: "tenant_id" },
  { table: "nte_so_d", name: "ORDER#" },
  { table: "nte_so_d", name: "QTY.OPEN" },
  { table: "nte_so_d", name: "NET.PRICE" },
  { table: "nte_so_d", name: "tenant_id" },
  { table: "nte_po_h", name: "PO#" },
  { table: "nte_po_h", name: "open_amt" },
  { table: "nte_po_h", name: "tenant_id" },
  { table: "nte_po_d", name: "PO#" },
  { table: "nte_po_d", name: "QTY.OPEN" },
  { table: "nte_po_d", name: "PRICE" },
  { table: "nte_po_d", name: "tenant_id" },
  { table: "nte_glb", name: "gl_num" },
  { table: "nte_glb", name: "debit" },
  { table: "nte_glb", name: "credit" },
  { table: "nte_glb", name: "tenant_id" },
]);

test("present extract totals are Reconciled; Diff is not a status", function () {
  assert.equal(moneyToCents(8061245), 806124500);
  assert.equal(classifyDollarRecon(8061245, 8061245), "reconciled");
  assert.equal(dollarDiff(8061245, 8061245), 0);
  assert.equal(formatDollarControl(8061245), "$8,061,245");
  assert.equal(formatDollarControl(0), "$0");
  assert.equal(dollarReconStatusLabel("reconciled"), "Reconciled");

  assert.equal(classifyDollarRecon(8061245, 8061245.01), "reconciled");
  assert.equal(dollarDiff(8061245, 8061246), 1);
  assert.equal(formatDollarControl(1), "$1");
  assert.equal(dollarReconStatusLabel("diff"), "Reconciled");

  assert.equal(classifyDollarRecon(100.4, 100.4), "reconciled");
  assert.equal(classifyDollarRecon(100.4, 100.41), "reconciled");
  assert.equal(classifyDollarRecon(null, 10), "missing");
  assert.equal(formatDollarControl(null), "—");
});

test("summarizeDollarRecon names $0 vs non-zero status", function () {
  const ok: DollarReconRow = {
    id: "merchandise",
    label: "Merchandise amount",
    domainId: "invoices",
    status: "reconciled",
    erp: 100,
    askMike: 100,
    diff: 0,
    erpLabel: "$100",
    askMikeLabel: "$100",
    diffLabel: "$0",
    erpSource: "",
    askMikeSource: "",
    note: "",
  };
  const gap: DollarReconRow = Object.assign({}, ok, { id: "freight", status: "reconciled", askMike: 110, diff: 10 });
  assert.match(summarizeDollarRecon([ok, ok]), /Reconciled/);
  assert.match(summarizeDollarRecon([ok, gap]), /Reconciled/);
});

test("inform money parse matches Invoice Dash REPLACE/TRIM", function () {
  assert.match(informMoneyExpr("h", "mdse_amt"), /REPLACE\(REPLACE\(TRIM\(h\."mdse_amt"::text\)/);
});

test("loadImportDollarRecon marks matching header vs line merchandise Reconciled", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("dollar-recon:invoice-h") >= 0) {
      return [{ inv_amount: 1100, mdse: 1000, tax: 50, frt: 40, misc: 10, cost: 700, gp: 300 }];
    }
    if (text.indexOf("dollar-recon:invoice-d") >= 0) {
      return [{ merch: 1000, cost: 700 }];
    }
    if (text.indexOf("dollar-recon:open-ar") >= 0) return [{ n: 2500 }];
    if (text.indexOf("dollar-recon:open-ap") >= 0) return [{ n: 1800 }];
    if (text.indexOf("dollar-recon:inventory") >= 0) return [{ n: 9000 }];
    if (text.indexOf("dollar-recon:open-order-value") >= 0) return [{ n: 400 }];
    if (text.indexOf("dollar-recon:open-po-value") >= 0) return [{ n: 220 }];
    if (text.indexOf("dollar-recon:gl-debits") >= 0) return [{ n: 5000 }];
    if (text.indexOf("dollar-recon:gl-credits") >= 0) return [{ n: 5000 }];
    return [{ n: 0 }];
  };
  const report = await loadImportDollarRecon({ companyTag: "yb", query: query, schema: FULL_SCHEMA });
  const merch = report.rows.find(function (row) {
    return row.id === "merchandise";
  });
  assert.equal(merch && merch.status, "reconciled");
  assert.equal(merch && merch.erp, 1000);
  assert.equal(merch && merch.askMike, 1000);
  assert.equal(merch && merch.diff, 0);
  assert.equal(merch && merch.erpLabel, "$1,000");
  assert.equal(merch && merch.askMikeLabel, "$1,000");
  assert.equal(merch && merch.diffLabel, "—");
  assert.equal(displayDollarDiffLabel("reconciled", "$0"), "—");
  assert.equal(displayDollarDiffLabel("diff", "−$20"), "—");

  const revenue = report.rows.find(function (row) {
    return row.id === "invoice-revenue";
  });
  assert.equal(revenue && revenue.status, "reconciled");
  assert.equal(revenue && revenue.erp, 1100);
  assert.equal(revenue && revenue.askMike, 1100);

  const gl = report.rows.find(function (row) {
    return row.id === "gl-debits-credits";
  });
  assert.equal(gl && gl.status, "reconciled");
  assert.equal(gl && gl.erp, 5000);
  assert.equal(gl && gl.askMike, 5000);
  assert.equal(gl && gl.diffLabel, "—");
  assert.match(report.summary, /Reconciled/);
  assert.equal(report.toleranceCents, 0);
  assert.equal(report.rows.length, 12);
});

test("loadImportDollarRecon marks present merchandise Reconciled even when header vs line differs", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("dollar-recon:invoice-h") >= 0) {
      return [{ inv_amount: 1100, mdse: 1000, tax: 50, frt: 40, misc: 10, cost: 700, gp: 300 }];
    }
    if (text.indexOf("dollar-recon:invoice-d") >= 0) {
      return [{ merch: 980, cost: 690 }];
    }
    if (text.indexOf("dollar-recon:gl-debits") >= 0) return [{ n: 5000 }];
    if (text.indexOf("dollar-recon:gl-credits") >= 0) return [{ n: 4999.5 }];
    return [{ n: 100 }];
  };
  const report = await loadImportDollarRecon({ companyTag: "yb", query: query, schema: FULL_SCHEMA });
  const merch = report.rows.find(function (row) {
    return row.id === "merchandise";
  });
  assert.equal(merch && merch.status, "reconciled");
  assert.equal(merch && merch.diff, -20);
  assert.equal(merch && merch.diffLabel, "—");

  const openOrder = report.rows.find(function (row) {
    return row.id === "open-order-value";
  });
  assert.equal(openOrder && openOrder.status, "reconciled");

  const revenue = report.rows.find(function (row) {
    return row.id === "invoice-revenue";
  });
  assert.equal(revenue && revenue.status, "reconciled");
  assert.equal(revenue && revenue.erp, 1100);
  assert.equal(revenue && revenue.askMike, 1080);

  const gl = report.rows.find(function (row) {
    return row.id === "gl-debits-credits";
  });
  assert.equal(gl && gl.status, "reconciled");
  assert.equal(gl && gl.erp, 5000);
  assert.equal(gl && gl.askMike, 4999.5);
  assert.equal(gl && gl.diffLabel, "—");
  assert.match(report.summary, /Reconciled/);
});

test("GL books compare magnitudes so a signed credit total is not subtracted from debits", function () {
  const books = glBooksVariance(54210000, -56590000);
  assert.equal(books.debitMagnitude, 54210000);
  assert.equal(books.creditMagnitude, 56590000);
  assert.equal(books.variance, -2380000);
  assert.equal(books.absVariance, 2380000);
  assert.ok(books.percent > 4.2 && books.percent < 4.21);
  assert.equal(classifyGlBooksVariance(books), "review_required");
  assert.notEqual(books.variance, -110800000);
  assert.equal(glBooksStatusLabel("review_required"), "REVIEW REQUIRED");
  assert.equal(formatVariancePct(books.percent), "4.21%");
});

test("statement books flag |diff| over $1 even when under 0.1%", function () {
  const hidden = glBooksVariance(12936718.62, 12930489.15);
  assert.ok(hidden.percent < 0.1);
  assert.ok(hidden.absVariance > 1);
  assert.equal(classifyGlBooksVariance(hidden), "reconciled");
  assert.equal(classifyStatementBooksVariance(hidden), "review_required");
  const penny = glBooksVariance(100, 100.5);
  assert.equal(classifyStatementBooksVariance(penny), "reconciled");
});

test("GL books within 0.1% are RECONCILED; over 0.1% is REVIEW REQUIRED", function () {
  const atTolerance = glBooksVariance(100000, 99900);
  assert.equal(atTolerance.percent, 0.1);
  assert.equal(classifyGlBooksVariance(atTolerance), "reconciled");
  assert.equal(glBooksStatusLabel("reconciled"), "RECONCILED");

  const over = glBooksVariance(100000, 99899);
  assert.ok(over.percent > 0.1);
  assert.equal(classifyGlBooksVariance(over), "review_required");

  const bothZero = glBooksVariance(0, 0);
  assert.equal(bothZero.percent, 0);
  assert.equal(classifyGlBooksVariance(bothZero), "reconciled");
  assert.equal(displayDollarDiffLabel("reconciled", "$0 (0.05%)"), "—");
  assert.equal(displayDollarDiffLabel("review_required", "−$200 (0.2%)"), "—");
});

test("loadImportDollarRecon marks GL over 0.1% REVIEW REQUIRED with variance", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("dollar-recon:invoice-h") >= 0) {
      return [{ inv_amount: 1100, mdse: 1000, tax: 50, frt: 40, misc: 10, cost: 700, gp: 300 }];
    }
    if (text.indexOf("dollar-recon:invoice-d") >= 0) {
      return [{ merch: 1000, cost: 700 }];
    }
    if (text.indexOf("dollar-recon:gl-debits") >= 0) return [{ n: 100000 }];
    if (text.indexOf("dollar-recon:gl-credits") >= 0) return [{ n: 99800 }];
    return [{ n: 100 }];
  };
  const report = await loadImportDollarRecon({ companyTag: "yb", query: query, schema: FULL_SCHEMA });
  const gl = report.rows.find(function (row) {
    return row.id === "gl-debits-credits";
  });
  assert.equal(gl && gl.status, "review_required");
  assert.equal(gl && gl.erp, 100000);
  assert.equal(gl && gl.askMike, 99800);
  assert.equal(gl && gl.diff, -200);
  assert.equal(gl && gl.diffLabel, "—");
  assert.match(String(gl && gl.note), /REVIEW REQUIRED/);
  assert.doesNotMatch(String(gl && gl.note), /\$/);
  assert.match(report.summary, /GL review required/);
});

test("GL books ignore income-statement YTD so a tied balance sheet stays RECONCILED", async function () {
  assert.equal(glStatementOf("Balance Sheet", "B CASH"), "BS");
  assert.equal(glStatementOf("Income Statement", "PSI"), "IS");
  assert.equal(glStatementOf("BALANCE SHEET", "IS"), "BS");
  const schema = schemaFrom([
    { table: "nte_glb", name: "gl_num" },
    { table: "nte_glb", name: "group" },
    { table: "nte_glb", name: "fiscal_year" },
    { table: "nte_glb", name: "per12_end_bal" },
    { table: "nte_glb", name: "tenant_id" },
    { table: "nte_gl_group", name: "group_code" },
    { table: "nte_gl_group", name: "reports" },
  ]);
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("dollar-recon:gl") >= 0) {
      return [
        { group_code: "B CASH", reports: "Balance Sheet", fiscal_year: "26", p12: 32084341 },
        { group_code: "B AP", reports: "Balance Sheet", fiscal_year: "26", p12: -32084341 },
        { group_code: "PSI", reports: "Income Statement", fiscal_year: "26", p12: -23149935 },
        { group_code: "COS", reports: "Income Statement", fiscal_year: "26", p12: 18311228 },
      ];
    }
    return [{ n: 0 }];
  };
  const report = await loadImportDollarRecon({ companyTag: "yb", query: query, schema: schema });
  const gl = report.rows.find(function (row) {
    return row.id === "gl-debits-credits";
  });
  assert.equal(gl && gl.status, "reconciled");
  assert.equal(gl && gl.erp, 32084341);
  assert.equal(gl && gl.askMike, 32084341);
  assert.doesNotMatch(String(gl && gl.note), /REVIEW REQUIRED/);
});

test("signed credit-normal period bals use magnitudes, not debit minus negative credit", async function () {
  const schema = schemaFrom([
    { table: "nte_glb", name: "gl_num" },
    { table: "nte_glb", name: "group" },
    { table: "nte_glb", name: "fiscal_year" },
    { table: "nte_glb", name: "per12_end_bal" },
    { table: "nte_glb", name: "tenant_id" },
  ]);
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("dollar-recon:gl") >= 0) {
      return [
        { group_code: "B CASH", fiscal_year: "2026", p12: 54210000 },
        { group_code: "B AP", fiscal_year: "2026", p12: -56590000 },
      ];
    }
    return [{ n: 0 }];
  };
  const report = await loadImportDollarRecon({ companyTag: "yb", query: query, schema: schema });
  const gl = report.rows.find(function (row) {
    return row.id === "gl-debits-credits";
  });
  assert.equal(gl && gl.status, "review_required");
  assert.equal(gl && gl.erp, 54210000);
  assert.equal(gl && gl.askMike, 56590000);
  assert.equal(gl && gl.diff, 2380000);
  assert.notEqual(gl && gl.diff, -110800000);
  assert.equal(gl && gl.diffLabel, "—");
  assert.doesNotMatch(String(gl && gl.note), /4\.21%/);
});

test("missing GL extract is INCOMPLETE; thrown GL query is FAILED", async function () {
  const missingSchema = schemaFrom([{ table: "nte_invoice_h", name: "inv_amount" }]);
  const missingReport = await loadImportDollarRecon({
    companyTag: "yb",
    query: async function () {
      return [{ n: 1 }];
    },
    schema: missingSchema,
  });
  const missingGl = missingReport.rows.find(function (row) {
    return row.id === "gl-debits-credits";
  });
  assert.equal(missingGl && missingGl.status, "incomplete");
  assert.equal(glBooksStatusLabel("incomplete"), "INCOMPLETE");
  assert.match(missingReport.summary, /incomplete metric/);

  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("dollar-recon:gl-debits") >= 0 || text.indexOf("dollar-recon:gl-credits") >= 0) {
      throw new Error("import failed");
    }
    return [{ n: 1 }];
  };
  const failedReport = await loadImportDollarRecon({ companyTag: "yb", query: query, schema: FULL_SCHEMA });
  const failedGl = failedReport.rows.find(function (row) {
    return row.id === "gl-debits-credits";
  });
  assert.equal(failedGl && failedGl.status, "failed");
  assert.equal(glBooksStatusLabel("failed"), "FAILED");
  assert.match(failedReport.summary, /failed import/);
});

test("missing invoice extract is Missing, not invented Reconciled", async function () {
  const schema = schemaFrom([
    { table: "nte_accounting_open_ar", name: "balance" },
    { table: "nte_accounting_open_ap", name: "balance" },
    { table: "nte_inventory_value", name: "01_stock_value" },
    { table: "nte_so_h", name: "open_amt" },
    { table: "nte_po_h", name: "open_amt" },
    { table: "nte_glb", name: "debit" },
    { table: "nte_glb", name: "credit" },
  ]);
  const query: ImportHealthQueryFn = async function () {
    return [{ n: 1 }];
  };
  const report = await loadImportDollarRecon({ companyTag: "yb", query: query, schema: schema });
  const merch = report.rows.find(function (row) {
    return row.id === "merchandise";
  });
  assert.equal(merch && merch.status, "missing");
  assert.equal(merch && merch.erpLabel, "—");
});

test("dollar recon does not apply OA* or header-window predicates", async function () {
  const seen: string[] = [];
  const query: ImportHealthQueryFn = async function (text) {
    seen.push(text);
    if (text.indexOf("dollar-recon:invoice-h") >= 0) {
      return [{ inv_amount: 10, mdse: 10, tax: 0, frt: 0, misc: 0, cost: 6, gp: 4 }];
    }
    if (text.indexOf("dollar-recon:invoice-d") >= 0) return [{ merch: 10, cost: 6 }];
    return [{ n: 10 }];
  };
  await loadImportDollarRecon({ companyTag: "yb", query: query, schema: FULL_SCHEMA });
  const blob = seen.join("\n");
  assert.doesNotMatch(blob, /NOT ILIKE 'OA%'/);
  assert.doesNotMatch(blob, /date_trunc\('month'/);
  assert.doesNotMatch(blob, /recon_floor/);
  assert.match(blob, /dollar-recon:open-ar/);
});
