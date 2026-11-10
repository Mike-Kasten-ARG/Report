import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { applyNteTenantWrappers } from "./askSql";
import {
  filterSalesInvoiceDetailRows,
  INVOICE_DETAIL_EXCLUDE_NON_SALES_SQL,
  invoiceDetailExcludeNonSalesSql,
  isNonSalesInvoiceProd,
  keepSalesInvoiceDetailProd,
  NON_SALES_INVOICE_PROD,
} from "./invoiceDetailSalesFilter";

const ROOT = process.cwd();

function sqlTemplatesFromSource(source: string) {
  const out: string[] = [];
  const re = /sql`([\s\S]*?)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    out.push(match[1]);
  }
  return out;
}

function walk(dir: string, out: string[]) {
  const entries = readdirSync(dir);
  for (let i = 0; i < entries.length; i++) {
    const full = join(dir, entries[i]);
    const rel = relative(ROOT, full).replace(/\\/g, "/");
    if (/(?:^|\/)(?:node_modules|\.git|\.next)$/.test(rel)) continue;
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (/\.tsx?$/.test(entries[i])) out.push(rel);
  }
}

/** Import recon / schema / indexes are not sales-returns UI reads. */
const SKIP_SALES_SCAN =
  /(?:^|\/)(?:.*\.test\.ts|importRecon\.ts|importDollarRecon\.ts|importHealth\.ts|importHealth\/|nteReadIndexes\.ts|schema\/route\.ts|invoiceDetailSalesFilter\.ts)$/;

/** Variance SKU panel + line totals must match header merch, which includes SP. */
const SP_KEEP_TO_MATCH_HEADER = "SP-KEEP-TO-MATCH-HEADER";

test("NON_SALES_INVOICE_PROD is exact SP, not a contains fragment", function () {
  assert.equal(NON_SALES_INVOICE_PROD, "SP");
  assert.equal(INVOICE_DETAIL_EXCLUDE_NON_SALES_SQL, "TRIM(\"PROD\") IS DISTINCT FROM 'SP'");
  assert.equal(invoiceDetailExcludeNonSalesSql("d"), "TRIM(d.\"PROD\") IS DISTINCT FROM 'SP'");
  assert.equal(invoiceDetailExcludeNonSalesSql("ddim"), "TRIM(ddim.\"PROD\") IS DISTINCT FROM 'SP'");
  assert.equal(invoiceDetailExcludeNonSalesSql(""), "TRIM(\"PROD\") IS DISTINCT FROM 'SP'");
});

test("isNonSalesInvoiceProd skips TRIM(PROD) = SP only", function () {
  assert.equal(isNonSalesInvoiceProd("SP"), true);
  assert.equal(isNonSalesInvoiceProd("SP "), true);
  assert.equal(isNonSalesInvoiceProd(" SP"), true);
  assert.equal(keepSalesInvoiceDetailProd("SP"), false);

  const keep = [
    "T-SPRINGFIELD",
    "SP*00172191",
    "SPARE",
    "sp",
    "Sp",
    "HUB-515SP",
    "PIPE-100",
    "",
    null,
    undefined,
  ];
  for (let i = 0; i < keep.length; i++) {
    assert.equal(
      isNonSalesInvoiceProd(keep[i]),
      false,
      "should keep " + JSON.stringify(keep[i])
    );
    assert.equal(keepSalesInvoiceDetailProd(keep[i]), true);
  }
});

test("filterSalesInvoiceDetailRows drops SP and returns non-SP", function () {
  const rows = [
    { prod: "SP", ext: -12 },
    { prod: "PIPE-100", ext: 40 },
    { prod: "T-SPRINGFIELD", ext: 18 },
    { prod: "SP*00172191", ext: 7 },
    { prod: "sp", ext: 3 },
    { prod: null, ext: 1 },
  ];
  const kept = filterSalesInvoiceDetailRows(rows, function (row) {
    return row.prod;
  });
  assert.deepEqual(
    kept.map(function (row) {
      return row.prod;
    }),
    ["PIPE-100", "T-SPRINGFIELD", "SP*00172191", "sp", null]
  );
  assert.equal(
    kept.reduce(function (n, row) {
      return n + row.ext;
    }, 0),
    69
  );
});

test("query-shaped predicate matches Neon exact equality, not ILIKE %SP%", function () {
  const warehouseSample = [
    { PROD: "SP", "LINE.EXT": "10.00" },
    { PROD: "T-SPRINGFIELD", "LINE.EXT": "25.00" },
    { PROD: "SP*00172191", "LINE.EXT": "5.00" },
    { PROD: "PIPE-100", "LINE.EXT": "100.00" },
  ];
  const sqlKeep = warehouseSample.filter(function (row) {
    return String(row.PROD || "").trim() !== NON_SALES_INVOICE_PROD;
  });
  const containsKeep = warehouseSample.filter(function (row) {
    return row.PROD.indexOf("SP") < 0;
  });
  assert.deepEqual(
    sqlKeep.map(function (row) {
      return row.PROD;
    }),
    ["T-SPRINGFIELD", "SP*00172191", "PIPE-100"]
  );
  assert.equal(containsKeep.length, 1, "contains-SP would wrongly drop real SKUs");
  assert.equal(containsKeep[0].PROD, "PIPE-100");
});

test("sales/returns nte_invoice_d SQL templates exclude PROD = SP exactly", function () {
  const files: string[] = [];
  walk(join(ROOT, "app/api"), files);
  walk(join(ROOT, "app/lib"), files);
  const missing: string[] = [];
  let scanned = 0;
  for (let i = 0; i < files.length; i++) {
    const rel = files[i];
    if (SKIP_SALES_SCAN.test(rel)) continue;
    const src = readFileSync(join(ROOT, rel), "utf8");
    if (src.indexOf("nte_invoice_d") < 0) continue;
    const templates = sqlTemplatesFromSource(src);
    for (let t = 0; t < templates.length; t++) {
      const sql = templates[t];
      if (sql.indexOf(SP_KEEP_TO_MATCH_HEADER) >= 0) continue;
      const aliasRe = /\b(?:FROM|JOIN)\s+public\.nte_invoice_d\s+(d|ddim)\b/gi;
      let m: RegExpExecArray | null;
      while ((m = aliasRe.exec(sql))) {
        scanned += 1;
        const alias = m[1];
        const needle = "TRIM(" + alias + ".\"PROD\") IS DISTINCT FROM 'SP'";
        if (sql.indexOf(needle) < 0) {
          missing.push(rel + " query " + (t + 1) + " alias " + alias);
        }
        assert.equal(
          sql.indexOf(alias + ".\"PROD\" NOT LIKE") < 0 &&
            sql.indexOf(alias + ".\"PROD\" ILIKE") < 0 &&
            sql.indexOf("%SP%") < 0,
          true,
          rel + " must not use contains-SP"
        );
      }
    }
  }
  assert.ok(scanned >= 80, "expected to scan invoice_d aliases, got " + scanned);
  assert.deepEqual(missing, []);
});

test("Ask Mike tenant wrapper also excludes nte_invoice_d PROD = SP", function () {
  const wrapped = applyNteTenantWrappers(
    "SELECT d.\"PROD\", d.\"LINE.EXT\" FROM public.nte_invoice_d d LIMIT 10",
    "yb"
  );
  assert.match(wrapped, /FROM \(SELECT \* FROM public\.nte_invoice_d WHERE TRIM\(tenant_id::text\) = 'yb' AND TRIM\("PROD"\) IS DISTINCT FROM 'SP'\) d/);
  const other = applyNteTenantWrappers("SELECT * FROM public.nte_invoice_h h LIMIT 1", "yb");
  assert.equal(other.indexOf("PROD"), -1);
});
