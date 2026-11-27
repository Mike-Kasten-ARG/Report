import assert from "node:assert/strict";
import { test } from "node:test";
import { assertServiceSqlBinds, fakeServiceSql, setServiceQueryForTests } from "./b/storeSql";
import { commitFromCsv, classifyRow, customerByNameQuery, insertImportBatchQuery, listImportBatchesQuery, locationByCustomerExternalRefQuery, mappedValues, parseCsv, parseImportFile, rowHasExtraCells, suggestMapping, validateMapping, IMPORT_COMMIT_BUDGET_MS, IMPORT_MAX_DURATION_S, IMPORT_MAX_ROWS, IMPORT_STOPPED_TOO_LONG, bytesToCsvText, importBatchStatusText, importProgressText, mapImportBatch } from "./importServiceTitan";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function lookups(over: Record<string, unknown> = {}): any {
  return Object.assign(
    {
      customerByRef: async function () { return null; },
      customerByDeletedRef: async function () { return null; },
      customerByName: async function () { return null; },
      customerByNameContact: async function () { return null; },
      locationByRef: async function () { return null; },
      locationByAddress: async function () { return null; },
      equipmentByRef: async function () { return null; },
      equipmentBySerial: async function () { return null; },
      partBySku: async function () { return null; },
      serviceBySku: async function () { return null; },
      modelBySku: async function () { return null; },
    },
    over
  );
}

test("parseCsv handles quoting, commas, and header variants", function () {
  const csv = 'Name,Phone,"Address, line"\n"Alvarez, Rosa","555-201-4410","418 Birchwood Ln"\nHarbor View Dental,555-340-7720,"90 Quay St, Suite 2"\n';
  const parsed = parseCsv(csv);
  assert.deepEqual(parsed.headers, ["Name", "Phone", "Address, line"]);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][0], "Alvarez, Rosa");
  assert.equal(parsed.rows[1][2], "90 Quay St, Suite 2");
});

test("escaped quotes and BOM survive parsing", function () {
  const csv = '\uFEFFName,Notes\n"Dana ""Dee"" Whitfield","He said ""ok"""\n';
  const parsed = parseCsv(csv);
  assert.equal(parsed.headers[0], "Name");
  assert.equal(parsed.rows[0][0], 'Dana "Dee" Whitfield');
  assert.equal(parsed.rows[0][1], 'He said "ok"');
});

test("suggestMapping matches ServiceTitan header variants", function () {
  const customers = suggestMapping(["Customer ID", "Customer Name", "Phone Number", "E-mail", "Type"], "customers");
  assert.equal(customers.external_ref, "Customer ID");
  assert.equal(customers.name, "Customer Name");
  assert.equal(customers.phone, "Phone Number");
  assert.equal(customers.email, "E-mail");
  assert.equal(customers.customer_type, "Type");

  const parts = suggestMapping(["Item Code", "Item Name", "Sale Price", "Unit Cost", "Hours"], "pricebook_parts");
  assert.equal(parts.sku, "Item Code");
  assert.equal(parts.name, "Item Name");
  assert.equal(parts.price, "Sale Price");
  assert.equal(parts.cost, "Unit Cost");
  assert.equal(parts.labor_hours, "Hours");
});

test("mappedValues applies a user mapping, not fixed headers", function () {
  const headers = ["Account", "Tel"];
  const mapping = { name: "Account", phone: "Tel", email: null };
  const values = mappedValues(headers, ["Rosa", "555"], mapping);
  assert.equal(values.name, "Rosa");
  assert.equal(values.phone, "555");
  assert.equal(values.email, undefined);
});

test("required mapping is enforced", function () {
  assert.throws(
    function () {
      validateMapping("customers", { name: null });
    },
    /Required column is not mapped/
  );
});

test("extra non-empty cells are not truncated", function () {
  const parsed = parseCsv("Name,Phone\nRosa,555,secret\n");
  assert.equal(parsed.rows[0].length, 3);
  assert.equal(parsed.rows[0][2], "secret");
  assert.equal(rowHasExtraCells(parsed.headers, parsed.rows[0]), true);
  const trailing = parseCsv("Name,Phone\nRosa,555,\n");
  assert.equal(rowHasExtraCells(trailing.headers, trailing.rows[0]), false);
});

test("equipment without id or serial is skipped", async function () {
  const classified = await classifyRow(
    "equipment",
    { location_external_ref: "ST-L1", description: "Condenser" },
    lookups()
  );
  assert.equal(classified.action, "skip");
  assert.equal(classified.message, "needs id or serial");
});

test("tab characters are not CSV delimiters", function () {
  const parsed = parseCsv("Name,Notes\nRosa\tAlvarez,left intact\n");
  assert.deepEqual(parsed.headers, ["Name", "Notes"]);
  assert.equal(parsed.rows[0][0], "Rosa\tAlvarez");
  assert.equal(parsed.rows[0][1], "left intact");
  const tsv = parseCsv("Name\tPhone\nRosa\t555\n");
  assert.deepEqual(tsv.headers, ["Name\tPhone"]);
});

test("no-ref customers classify as update when name+phone match", async function () {
  const classified = await classifyRow(
    "customers",
    { name: "Rosa Alvarez", phone: "(555) 201-4410", email: "rosa.alvarez@example.com" },
    lookups({
      customerByNameContact: async function (name: string, phone: string, email: string) {
        assert.equal(name, "Rosa Alvarez");
        assert.equal(phone, "(555) 201-4410");
        assert.equal(email, "rosa.alvarez@example.com");
        return { id: "cust-1" };
      },
    })
  );
  assert.equal(classified.action, "update");
});

test("row cap rejects oversized CSVs", function () {
  const headers = "Name\n";
  const lines = [];
  for (let i = 0; i < IMPORT_MAX_ROWS + 2; i++) lines.push("Row " + i);
  assert.throws(
    function () {
      parseImportFile(headers + lines.join("\n"), "customers");
    },
    /Too many rows/
  );
});

test("xlsx zip signature is rejected with a CSV instruction", function () {
  const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]);
  assert.throws(
    function () {
      bytesToCsvText(bytes, "export.xlsx");
    },
    /Save the ServiceTitan export as CSV/
  );
});

test("file size cap", function () {
  const bytes = new Uint8Array(2 * 1024 * 1024 + 1);
  assert.throws(
    function () {
      bytesToCsvText(bytes, "big.csv");
    },
    /too large/i
  );
});

test("bad rows classify as error; missing name/sku", async function () {
  const missingName = await classifyRow("customers", { name: "" }, lookups());
  assert.equal(missingName.action, "error");
  const missingSku = await classifyRow("pricebook_parts", { sku: "", name: "Cap" }, lookups());
  assert.equal(missingSku.action, "error");
  const needsId = await classifyRow("customers", { name: "No Id" }, lookups());
  assert.equal(needsId.action, "skip");
  assert.equal(needsId.message, "needs id");
});

test("dedupe classifies existing ST id / SKU as update", async function () {
  const fns = lookups({
    customerByRef: async function (ref: string) {
      return ref === "C1" ? { id: "cust-1" } : null;
    },
    customerByDeletedRef: async function (ref: string) {
      return ref === "C-DEL" ? { id: "cust-dead" } : null;
    },
    partBySku: async function (sku: string) {
      return sku.toUpperCase() === "CAP-455-440" ? { id: "part-1" } : null;
    },
  });
  const customer = await classifyRow("customers", { name: "Rosa", external_ref: "C1" }, fns);
  assert.equal(customer.action, "update");
  const restored = await classifyRow("customers", { name: "Rosa", external_ref: "C-DEL" }, fns);
  assert.equal(restored.action, "update");
  const fresh = await classifyRow("customers", { name: "Rosa", external_ref: "C9" }, fns);
  assert.equal(fresh.action, "insert");
  const part = await classifyRow("pricebook_parts", { sku: "CAP-455-440", name: "Cap" }, fns);
  assert.equal(part.action, "update");
});

test("unclosed CSV quotes are invalid", function () {
  assert.throws(
    function () {
      parseCsv('Name,Notes\n"open');
    },
    /CSV is invalid/
  );
});

test("raw database errors never reach import results", async function () {
  setServiceQueryForTests(
    fakeServiceSql(function (text) {
      if (/service_import_batches/.test(text)) return [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }];
      if (/service_sequences/.test(text)) return [{ value: 1 }];
      if (/INSERT INTO public\.service_customers/.test(text)) {
        const err = new Error('password=hunter2 syntax error at or near "foo"');
        (err as { code?: string }).code = "42601";
        throw err;
      }
      return [];
    })
  );
  try {
    const result = await commitFromCsv({
      tenantId: "11111111-1111-4111-8111-111111111111",
      createdBy: "mike",
      entity: "customers",
      filename: "c.csv",
      csvText: "Customer ID,Customer Name\nST-X,Leak Probe\n",
      mapping: { external_ref: "Customer ID", name: "Customer Name" },
    });
    assert.equal(result.errors.length, 1);
    assert.equal(result.errors[0].message, "Bad row (2)");
    assert.equal(JSON.stringify(result.errors).indexOf("password"), -1);
    assert.equal(JSON.stringify(result.errors).indexOf("syntax error"), -1);
  } finally {
    setServiceQueryForTests(null);
  }
});

test("classifyRow catch returns generic copy, not the raw throw", async function () {
  const classified = await classifyRow(
    "customers",
    { name: "Rosa Alvarez", phone: "(555) 201-4410" },
    lookups({
      customerByNameContact: async function () {
        throw new Error("password=hunter2");
      },
    })
  );
  assert.equal(classified.action, "error");
  assert.equal(classified.message, "Bad row");
  assert.equal(JSON.stringify(classified).indexOf("password"), -1);
  assert.equal(JSON.stringify(classified).indexOf("hunter2"), -1);
});

test("no-ref same name with a different phone and email classifies as insert", async function () {
  const classified = await classifyRow(
    "customers",
    { name: "Acme Corp", phone: "(555) 222-0002", email: "b@x.com" },
    lookups({
      customerByNameContact: async function (name: string, phone: string, email: string) {
        assert.equal(name, "Acme Corp");
        assert.equal(phone, "(555) 222-0002");
        assert.equal(email, "b@x.com");
        return null;
      },
    })
  );
  assert.equal(classified.action, "insert");
});

test("import commit budget is below the route maxDuration", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const root = join(here, "../../..");
  const commitSrc = readFileSync(join(root, "app/api/service/import/commit/route.ts"), "utf8");
  const previewSrc = readFileSync(join(root, "app/api/service/import/preview/route.ts"), "utf8");
  assert.match(commitSrc, /export const maxDuration = 300/);
  assert.match(previewSrc, /export const maxDuration = 300/);
  assert.equal(IMPORT_MAX_DURATION_S, 300);
  assert.equal(IMPORT_COMMIT_BUDGET_MS, IMPORT_MAX_DURATION_S * 1000 - 45000);
  assert.ok(IMPORT_COMMIT_BUDGET_MS < IMPORT_MAX_DURATION_S * 1000);
});

test("listImportBatches SQL is tenant-scoped and lists committed and failed (no preview)", function () {
  const q = listImportBatchesQuery("11111111-1111-1111-1111-111111111111", 50);
  assertServiceSqlBinds(q.text, q.values);
  assert.match(q.text, /tenant_id = \$1::uuid/);
  assert.match(q.text, /status IN \('committed', 'failed'\)/);
  assert.doesNotMatch(q.text, /preview/);
});

test("commit and list batch public shape is imported/total/partial, Partial (X of Y)", function () {
  const mapped = mapImportBatch({
    id: "b1",
    filename: "parts.csv",
    status: "failed",
    inserted: 1,
    updated: 0,
    row_count: 2,
    errors: [{ row: 3, message: IMPORT_STOPPED_TOO_LONG }],
  });
  assert.equal(mapped.status, "partial");
  assert.equal(mapped.imported, 1);
  assert.equal(mapped.total, 2);
  assert.equal(mapped.partial, true);
  assert.equal(importProgressText(1, 2), "1 of 2 imported");
  assert.equal(importBatchStatusText(mapped), "Partial (1 of 2)");
  const emptyFail = mapImportBatch({
    status: "failed",
    inserted: 0,
    updated: 0,
    row_count: 1,
    errors: [{ row: 2, message: "Name is required" }],
  });
  assert.equal(emptyFail.status, "failed");
  assert.equal(emptyFail.partial, false);
});

test("import customer-by-name and location-by-customer-ref SQL are tenant-scoped (T28/T29)", function () {
  const nameQ = customerByNameQuery("11111111-1111-1111-1111-111111111111", "Harbor View Dental");
  assertServiceSqlBinds(nameQ.text, nameQ.values);
  assert.match(nameQ.text, /tenant_id = \$1::uuid/);
  const locQ = locationByCustomerExternalRefQuery("11111111-1111-1111-1111-111111111111", "ST-T29");
  assertServiceSqlBinds(locQ.text, locQ.values);
  assert.match(locQ.text, /loc\.tenant_id = \$1::uuid/);
});

test("import batch insert SQL is fully typed", function () {
  const q = insertImportBatchQuery({
    tenantId: "11111111-1111-1111-1111-111111111111",
    entity: "customers",
    filename: "customers.csv",
    rowCount: 2,
    inserted: 2,
    updated: 0,
    skipped: 0,
    errors: [],
    status: "committed",
    createdBy: "mike",
  });
  assertServiceSqlBinds(q.text, q.values);
  assert.match(q.text, /tenant_id/);
});

test("fake sql bind check runs on batch insert", async function () {
  let seen = 0;
  setServiceQueryForTests(
    fakeServiceSql(function (text, values) {
      seen += 1;
      assert.match(text, /service_import_batches/);
      assert.equal(values[1], "customers");
      return [{ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" }];
    })
  );
  try {
    const { recordImportBatch } = await import("./importServiceTitan");
    const id = await recordImportBatch({
      tenantId: "11111111-1111-1111-1111-111111111111",
      entity: "customers",
      filename: "c.csv",
      rowCount: 1,
      inserted: 1,
      updated: 0,
      skipped: 0,
      errors: [],
      status: "preview",
      createdBy: "mike",
    });
    assert.equal(id, "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    assert.equal(seen, 1);
  } finally {
    setServiceQueryForTests(null);
  }
});
