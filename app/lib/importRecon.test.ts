import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyReconGap,
  denseRightMonthFloorSql,
  ignoreLeftNotePrefixSql,
  ignoreLeftPrefixSql,
  informDateExpr,
  isObviousGap,
  loadImportRecon,
  receiptFeedCheck,
  reconPartialDomainIds,
  sanitizeReconNotePrefix,
  sanitizeReconPrefix,
  summarizeRecon,
  type ReconCheck,
} from "./importRecon";
import { tablesByName, type ImportHealthQueryFn } from "./importHealth";
import type { SchemaColumn } from "./dataFreshness";
import { NO_RECEIPT_DATA_LOADED, RECEIPT_FEED_CHECK_ID } from "./receiptFeed";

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

test("obvious gap threshold treats tiny books and 1% misses as gaps", function () {
  assert.equal(isObviousGap(0, 1000), false);
  assert.equal(isObviousGap(5, 1000), false);
  assert.equal(isObviousGap(12, 1000), true);
  assert.equal(isObviousGap(3, 20), true);
  assert.equal(classifyReconGap(0, 100), "ok");
  assert.equal(classifyReconGap(2, 1000), "watch");
  assert.equal(classifyReconGap(20, 1000), "gap");
});

test("summarizeRecon and partial domain ids ignore expected-tables for domain paint", function () {
  const checks: ReconCheck[] = [
    {
      id: "expected-tables",
      label: "Expected",
      domainId: "invoices",
      status: "gap",
      expected: "",
      landed: "",
      gapCount: 1,
      gapLabel: "",
      note: "",
      samples: [],
    },
    {
      id: "invoice-header-lines",
      label: "Invoice headers vs lines",
      domainId: "invoices",
      status: "gap",
      expected: "",
      landed: "",
      gapCount: 40,
      gapLabel: "",
      note: "",
      samples: [{ key: "INV-1", customer: "Acme", salesman: "LEE" }],
    },
  ];
  assert.deepEqual(reconPartialDomainIds(checks), ["invoices"]);
  assert.match(summarizeRecon(checks), /obvious gap/);
});

test("loadImportRecon counts header orphans and samples customer/salesman for Demo overlay", async function () {
  const schema = schemaFrom([
    { table: "nte_invoice_h", name: "invoice_num" },
    { table: "nte_invoice_h", name: "tenant_id" },
    { table: "nte_invoice_h", name: "cust_nm" },
    { table: "nte_invoice_h", name: "slsman" },
    { table: "nte_invoice_d", name: "INVOICE#" },
    { table: "nte_invoice_d", name: "tenant_id" },
    { table: "nte_so_h", name: "order_num" },
    { table: "nte_so_h", name: "tenant_id" },
    { table: "nte_so_d", name: "ORDER#" },
    { table: "nte_so_d", name: "tenant_id" },
    { table: "nte_quotes_h", name: "order_num" },
    { table: "nte_quotes_d", name: "order_num" },
    { table: "nte_po_h", name: "po_num" },
    { table: "nte_po_d", name: "po_num" },
    { table: "nte_accounting_open_ar", name: "invoice_num" },
    { table: "nte_accounting_open_ar", name: "tenant_id" },
    { table: "nte_accounting_open_ap", name: "invoice_num" },
    { table: "nte_inventory_value", name: "prod_num" },
    { table: "nte_inventory_status", name: "prod_num" },
    { table: "nte_glb", name: "gl_num" },
  ]);
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("COUNT(DISTINCT") >= 0 && text.indexOf("nte_invoice_h") >= 0) return [{ n: 100 }];
    if (text.indexOf("COUNT(DISTINCT") >= 0 && text.indexOf("nte_invoice_d") >= 0) return [{ n: 90 }];
    if (text.indexOf("NOT EXISTS") >= 0 && text.indexOf("LIMIT 5") >= 0 && text.indexOf("nte_invoice_h") >= 0) {
      return [{ key: "10021", customer: "Y&B Lighting", salesman: "NATHAN WEISS" }];
    }
    if (text.indexOf("NOT EXISTS") >= 0 && text.indexOf("nte_invoice_h") >= 0) return [{ n: 12 }];
    if (text.indexOf("COUNT(DISTINCT") >= 0) return [{ n: 10 }];
    if (text.indexOf("NOT EXISTS") >= 0) return [{ n: 0 }];
    return [];
  };
  const report = await loadImportRecon({
    companyTag: "yb",
    query: query,
    schema: schema,
  });
  const invoices = report.checks.find(function (row) {
    return row.id === "invoice-header-lines";
  });
  assert.equal(invoices && invoices.status, "gap");
  assert.equal(invoices && invoices.gapCount, 12);
  assert.equal(invoices && invoices.samples[0] && invoices.samples[0].customer, "Y&B Lighting");
  assert.equal(invoices && invoices.samples[0] && invoices.samples[0].salesman, "NATHAN WEISS");
  assert.ok(report.partialDomainIds.indexOf("invoices") >= 0);
  const expected = report.checks.find(function (row) {
    return row.id === "expected-tables";
  });
  assert.equal(expected && expected.status, "ok");
});

test("AR recon helpers ignore OA prefixes and build a dense header-month floor", function () {
  assert.equal(sanitizeReconPrefix("OA*; drop"), "OAdrop");
  assert.equal(sanitizeReconNotePrefix("Deposit Invoice'; drop"), "Deposit Invoice drop");
  assert.match(ignoreLeftPrefixSql("h", "invoice_num", ["OA"]), /NOT ILIKE 'OA%'/);
  assert.match(ignoreLeftNotePrefixSql("h", "dispute_note_sv", ["Deposit Invoice"]), /NOT ILIKE 'Deposit Invoice%'/);
  assert.match(informDateExpr("h", "invoice_date"), /MM\/DD\/YYYY/);
  const floor = denseRightMonthFloorSql({
    rightTable: "nte_invoice_h",
    rightKey: "invoice_num",
    rightDateCol: "inv_date",
    rightTenant: "tenant_id",
    companyTag: "yb",
    paramIndex: 2,
  });
  assert.match(floor.sql, /date_trunc\('month'/);
  assert.match(floor.sql, /HAVING COUNT\(\*\) >= 100/);
  assert.deepEqual(floor.params, ["yb"]);
});

test("Open AR recon excludes OA keys, deposit-invoice notes, and invoices older than the header extract window", async function () {
  const schema = schemaFrom([
    { table: "nte_invoice_h", name: "invoice_num" },
    { table: "nte_invoice_h", name: "inv_date" },
    { table: "nte_invoice_h", name: "tenant_id" },
    { table: "nte_invoice_d", name: "INVOICE#" },
    { table: "nte_so_h", name: "order_num" },
    { table: "nte_so_d", name: "ORDER#" },
    { table: "nte_quotes_h", name: "order_num" },
    { table: "nte_quotes_d", name: "order_num" },
    { table: "nte_po_h", name: "po_num" },
    { table: "nte_po_d", name: "po_num" },
    { table: "nte_accounting_open_ar", name: "invoice_num" },
    { table: "nte_accounting_open_ar", name: "invoice_date" },
    { table: "nte_accounting_open_ar", name: "dispute_note_sv" },
    { table: "nte_accounting_open_ar", name: "shipto" },
    { table: "nte_accounting_open_ar", name: "tenant_id" },
    { table: "nte_accounting_open_ap", name: "invoice_num" },
    { table: "nte_inventory_value", name: "prod_num" },
    { table: "nte_inventory_status", name: "prod_num" },
    { table: "nte_glb", name: "gl_num" },
  ]);
  const seen: string[] = [];
  const query: ImportHealthQueryFn = async function (text) {
    seen.push(text);
    if (text.indexOf("nte_accounting_open_ar") >= 0 && text.indexOf("COUNT(DISTINCT") >= 0) return [{ n: 5538 }];
    if (text.indexOf("nte_invoice_h") >= 0 && text.indexOf("COUNT(DISTINCT") >= 0) return [{ n: 67256 }];
    if (text.indexOf("nte_accounting_open_ar") >= 0 && text.indexOf("NOT EXISTS") >= 0) return [{ n: 0 }];
    if (text.indexOf("COUNT(DISTINCT") >= 0) return [{ n: 10 }];
    if (text.indexOf("NOT EXISTS") >= 0) return [{ n: 0 }];
    return [];
  };
  const report = await loadImportRecon({ companyTag: "yb", query: query, schema: schema });
  const ar = report.checks.find(function (row) {
    return row.id === "ar-invoice-headers";
  });
  assert.equal(ar && ar.status, "ok");
  assert.equal(ar && ar.gapCount, 0);
  assert.match(String(ar && ar.expected), /5,538/);
  assert.match(String(ar && ar.note), /deposit-invoice/);
  const arSql = seen.filter(function (text) {
    return text.indexOf("nte_accounting_open_ar") >= 0;
  });
  assert.ok(arSql.length >= 2);
  for (let i = 0; i < arSql.length; i++) {
    assert.match(arSql[i], /NOT ILIKE 'OA%'/);
    assert.match(arSql[i], /NOT ILIKE 'Deposit Invoice%'/);
    assert.match(arSql[i], /date_trunc\('month'/);
  }
  assert.ok(report.partialDomainIds.indexOf("ar") < 0);
});

test("Open AR recon does not invent a deposit-note filter when the column is absent", async function () {
  const schema = schemaFrom([
    { table: "nte_invoice_h", name: "invoice_num" },
    { table: "nte_invoice_h", name: "inv_date" },
    { table: "nte_invoice_h", name: "tenant_id" },
    { table: "nte_invoice_d", name: "INVOICE#" },
    { table: "nte_so_h", name: "order_num" },
    { table: "nte_so_d", name: "ORDER#" },
    { table: "nte_quotes_h", name: "order_num" },
    { table: "nte_quotes_d", name: "order_num" },
    { table: "nte_po_h", name: "po_num" },
    { table: "nte_po_d", name: "po_num" },
    { table: "nte_accounting_open_ar", name: "invoice_num" },
    { table: "nte_accounting_open_ar", name: "invoice_date" },
    { table: "nte_accounting_open_ar", name: "shipto" },
    { table: "nte_accounting_open_ar", name: "tenant_id" },
    { table: "nte_accounting_open_ap", name: "invoice_num" },
    { table: "nte_inventory_value", name: "prod_num" },
    { table: "nte_inventory_status", name: "prod_num" },
    { table: "nte_glb", name: "gl_num" },
  ]);
  const seen: string[] = [];
  const query: ImportHealthQueryFn = async function (text) {
    seen.push(text);
    if (text.indexOf("nte_accounting_open_ar") >= 0 && text.indexOf("COUNT(DISTINCT") >= 0) return [{ n: 5540 }];
    if (text.indexOf("nte_invoice_h") >= 0 && text.indexOf("COUNT(DISTINCT") >= 0) return [{ n: 67256 }];
    if (text.indexOf("nte_accounting_open_ar") >= 0 && text.indexOf("NOT EXISTS") >= 0 && text.indexOf("LIMIT 5") >= 0) {
      return [{ key: "394015", customer: "00000001" }];
    }
    if (text.indexOf("nte_accounting_open_ar") >= 0 && text.indexOf("NOT EXISTS") >= 0) return [{ n: 2 }];
    if (text.indexOf("COUNT(DISTINCT") >= 0) return [{ n: 10 }];
    if (text.indexOf("NOT EXISTS") >= 0) return [{ n: 0 }];
    return [];
  };
  const report = await loadImportRecon({ companyTag: "yb", query: query, schema: schema });
  const ar = report.checks.find(function (row) {
    return row.id === "ar-invoice-headers";
  });
  assert.equal(ar && ar.status, "watch");
  assert.equal(ar && ar.gapCount, 2);
  const arSql = seen.filter(function (text) {
    return text.indexOf("nte_accounting_open_ar") >= 0;
  });
  for (let i = 0; i < arSql.length; i++) {
    assert.doesNotMatch(arSql[i], /Deposit Invoice/);
    assert.match(arSql[i], /NOT ILIKE 'OA%'/);
  }
});

test("BI recon does not treat nte_customer as a BI field — customer master is CRM only", async function () {
  const schema = schemaFrom([
    { table: "nte_invoice_h", name: "invoice_num" },
    { table: "nte_invoice_h", name: "cust_num" },
    { table: "nte_invoice_h", name: "tenant_id" },
    { table: "nte_invoice_d", name: "INVOICE#" },
    { table: "nte_so_h", name: "order_num" },
    { table: "nte_so_d", name: "ORDER#" },
    { table: "nte_quotes_h", name: "order_num" },
    { table: "nte_quotes_d", name: "order_num" },
    { table: "nte_po_h", name: "po_num" },
    { table: "nte_po_d", name: "po_num" },
    { table: "nte_accounting_open_ar", name: "invoice_num" },
    { table: "nte_accounting_open_ap", name: "invoice_num" },
    { table: "nte_inventory_value", name: "prod_num" },
    { table: "nte_inventory_status", name: "prod_num" },
    { table: "nte_glb", name: "gl_num" },
  ]);
  const query: ImportHealthQueryFn = async function () {
    return [{ n: 0 }];
  };
  const report = await loadImportRecon({ companyTag: "yb", query: query, schema: schema });
  const customers = report.checks.find(function (row) {
    return row.id === "invoice-customer-master";
  });
  assert.equal(customers, undefined);
  const expected = report.checks.find(function (row) {
    return row.id === "expected-tables";
  });
  assert.doesNotMatch(JSON.stringify(expected || {}), /nte_customer/);
});

test("PO receipt feed recon is a gap when this tenant's PO book has rows and receipts are 0", async function () {
  const schema = schemaFrom([
    { table: "nte_po_h", name: "po_num" },
    { table: "nte_po_h", name: "tenant_id" },
    { table: "nte_po_d", name: "po_num" },
    { table: "nte_po_d", name: "tenant_id" },
    { table: "nte_po_receipts", name: "po_num" },
    { table: "nte_po_receipts", name: "tenant_id" },
    { table: "nte_invoice_h", name: "invoice_num" },
    { table: "nte_invoice_d", name: "INVOICE#" },
    { table: "nte_so_h", name: "order_num" },
    { table: "nte_so_d", name: "ORDER#" },
    { table: "nte_quotes_h", name: "order_num" },
    { table: "nte_quotes_d", name: "order_num" },
    { table: "nte_accounting_open_ar", name: "invoice_num" },
    { table: "nte_accounting_open_ap", name: "invoice_num" },
    { table: "nte_inventory_value", name: "prod_num" },
    { table: "nte_inventory_status", name: "prod_num" },
    { table: "nte_glb", name: "gl_num" },
  ]);
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_po_receipts") >= 0) return [{ n: 0 }];
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_po_h") >= 0) return [{ n: 12116 }];
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_po_d") >= 0) return [{ n: 51055 }];
    if (text.indexOf("COUNT(DISTINCT") >= 0) return [{ n: 10 }];
    if (text.indexOf("NOT EXISTS") >= 0) return [{ n: 0 }];
    return [];
  };
  const check = await receiptFeedCheck({ companyTag: "yb", query: query, schema: schema });
  assert.equal(check.id, RECEIPT_FEED_CHECK_ID);
  assert.equal(check.status, "gap");
  assert.equal(check.gapLabel, NO_RECEIPT_DATA_LOADED);
  assert.match(check.note, /No receipt data loaded/);
  const report = await loadImportRecon({ companyTag: "yb", query: query, schema: schema });
  assert.ok(report.partialDomainIds.indexOf("purchasing") >= 0);
});

