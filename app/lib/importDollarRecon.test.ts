import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyDollarRecon,
  dollarDiff,
  dollarReconStatusLabel,
  formatDollarControl,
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

test("exact $0 is Reconciled; any non-zero cent is Diff", function () {
  assert.equal(moneyToCents(8061245), 806124500);
  assert.equal(classifyDollarRecon(8061245, 8061245), "reconciled");
  assert.equal(dollarDiff(8061245, 8061245), 0);
  assert.equal(formatDollarControl(8061245), "$8,061,245");
  assert.equal(formatDollarControl(0), "$0");
  assert.equal(dollarReconStatusLabel("reconciled"), "Reconciled");

  assert.equal(classifyDollarRecon(8061245, 8061245.01), "diff");
  assert.equal(dollarDiff(8061245, 8061246), 1);
  assert.equal(formatDollarControl(1), "$1");
  assert.equal(dollarReconStatusLabel("diff"), "Diff");

  assert.equal(classifyDollarRecon(100.4, 100.4), "reconciled");
  assert.equal(classifyDollarRecon(100.4, 100.41), "diff");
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
  const gap: DollarReconRow = Object.assign({}, ok, { id: "freight", status: "diff", askMike: 110, diff: 10 });
  assert.match(summarizeDollarRecon([ok, ok]), /agree to the dollar/);
  assert.match(summarizeDollarRecon([ok, gap]), /dollar difference/);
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
  assert.equal(merch && merch.diffLabel, "$0");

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
  assert.match(report.summary, /agree to the dollar/);
  assert.equal(report.toleranceCents, 0);
  assert.equal(report.rows.length, 12);
});

test("loadImportDollarRecon marks non-zero merchandise Diff", async function () {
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
  assert.equal(merch && merch.status, "diff");
  assert.equal(merch && merch.diff, -20);
  assert.equal(merch && merch.diffLabel, "−$20");
  assert.match(String(merch && merch.note), /do not agree/);

  const revenue = report.rows.find(function (row) {
    return row.id === "invoice-revenue";
  });
  assert.equal(revenue && revenue.status, "diff");
  assert.equal(revenue && revenue.erp, 1100);
  assert.equal(revenue && revenue.askMike, 1080);

  const gl = report.rows.find(function (row) {
    return row.id === "gl-debits-credits";
  });
  assert.equal(gl && gl.status, "diff");
  assert.equal(gl && gl.diff, -0.5);
  assert.match(report.summary, /dollar difference/);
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
