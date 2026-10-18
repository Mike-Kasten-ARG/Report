import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { UNAVAILABLE_LABEL } from "./format/display";
import { formatDrilldownTotal, formatMoney } from "./drilldown";
import { packReturnsDrilldown } from "./loadReturnsDrilldown";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function sqlTemplatesFromSource(source: string) {
  const out: string[] = [];
  const re = /sql`([\s\S]*?)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) out.push(match[1]);
  return out;
}

function loadReturnLinesSql() {
  const source = read("app/lib/returnsLib.ts");
  const start = source.indexOf("export async function loadReturnLines");
  const end = source.indexOf("export async function loadReturnCustomers");
  return sqlTemplatesFromSource(source.slice(start, end));
}

/** CONTACT ELECTRIC / SMALLS-style return lines: non-zero page amounts, larger full-set SQL totals. */
function contactElectricPayload() {
  const rows = [];
  for (let i = 0; i < 50; i++) {
    rows.push({
      date: "2026-09-12",
      invoice: String(410000 + i),
      customer: "CONTACT ELECTRIC",
      custNum: "0000137",
      salesman: "H",
      branch: "10",
      product: "THHN-" + i,
      productLine: i % 2 === 0 ? "PIPE" : "THHN",
      qty: -2,
      absQty: 2,
      sales: 100.25,
      gp: 20.05,
    });
  }
  return {
    rows,
    totals: {
      matching: 123,
      loaded: 50,
      returnSales: 6607.39,
      returnGp: 1439.9,
    },
  };
}

test("returns drill tiles use unbounded SQL ABS totals, not the current page", function () {
  const packed = packReturnsDrilldown(contactElectricPayload(), { page: 0, pageSize: 50 });
  let pageSales = 0;
  let pageGp = 0;
  for (let i = 0; i < packed.rows.length; i++) {
    pageSales += Number(packed.rows[i].sales);
    pageGp += Number(packed.rows[i].gp);
  }
  assert.equal(packed.rows.length, 50);
  assert.equal(pageSales, 5012.5);
  assert.notEqual(packed.totals.revenue, pageSales);
  assert.notEqual(packed.totals.gp, pageGp);
  assert.equal(packed.totals.revenue, 6607.39);
  assert.equal(packed.totals.gp, 1439.9);
  assert.equal(packed.totalRows, 50);
  assert.equal(packed.totals.rows, 123);
  assert.equal(packed.truncated, true);
  assert.equal(packed.dash, "returns");
  assert.equal(packed.amountLabel, "Return $");
  assert.equal(formatDrilldownTotal(undefined, packed.totals.revenue), "$6,607.39");
  assert.equal(formatDrilldownTotal(undefined, packed.totals.gp), "$1,439.90");
});

test("missing returns totals stay unavailable instead of $0.00", function () {
  const rows = [];
  for (let i = 0; i < 26; i++) {
    rows.push({
      date: "2026-04-03",
      invoice: String(390000 + i),
      customer: "CONTACT ELECTRIC",
      salesman: "H",
      product: "SKU-" + i,
      qty: -1,
      absQty: 1,
      sales: 88.4,
      gp: 17.2,
    });
  }
  const packed = packReturnsDrilldown({ rows: rows });
  assert.equal(packed.rows.length, 26);
  assert.equal(packed.rows[0].sales, 88.4);
  assert.equal(packed.totals.revenue, null);
  assert.equal(packed.totals.gp, null);
  assert.equal(formatDrilldownTotal(undefined, packed.totals.revenue), UNAVAILABLE_LABEL);
  assert.equal(formatDrilldownTotal(undefined, packed.totals.gp), UNAVAILABLE_LABEL);
  assert.notEqual(formatDrilldownTotal(undefined, packed.totals.revenue), "$0.00");
  assert.equal(formatMoney(undefined), "$0.00");
  assert.equal(formatDrilldownTotal(undefined, 0), "$0.00");
});

test("product line, salesman, and date filters ride on the unbounded totals query", function () {
  const templates = loadReturnLinesSql();
  assert.ok(templates.length >= 2, "expected count + rows SQL");
  const totalsSql = templates[0];
  assert.equal(/\bLIMIT\b/i.test(totalsSql), false, "full-set totals must not LIMIT");
  assert.match(totalsSql, /as matching/);
  assert.match(totalsSql, /COALESCE\(SUM\(ABS\(ext\)\) FILTER \(WHERE qty < 0/);
  assert.match(totalsSql, /COALESCE\(SUM\(ext\) FILTER \(WHERE qty > 0/);
  assert.match(totalsSql, /d\."LINE\.NET\.GP\$"/);
  assert.match(totalsSql, /d\."LINE\.GP\$"/);
  assert.match(totalsSql, /TRIM\(d\."PROD"\) IS DISTINCT FROM 'SP'/);
  assert.match(totalsSql, /q\.startDate/);
  assert.match(totalsSql, /q\.endDate/);
  assert.match(totalsSql, /q\.productLine/);
  assert.match(totalsSql, /q\.salesman/);
  assert.match(totalsSql, /q\.customer/);
  assert.match(totalsSql, /QTY\.SHP/);
  const rowSql = templates[1];
  assert.match(rowSql, /q\.productLine/);
  assert.match(rowSql, /q\.salesman/);
  assert.match(rowSql, /q\.startDate/);
  assert.match(rowSql, /TRIM\(d\."PROD"\) IS DISTINCT FROM 'SP'/);
});

test("RawDataPage formats missing tile totals as unavailable", function () {
  const page = read("app/components/RawDataPage.tsx");
  assert.match(page, /formatDrilldownTotal/);
  assert.doesNotMatch(page, /formatMoney\(value \|\| 0\)/);
  assert.match(page, /data\?\.dash === ["']returns["']/);
  assert.match(page, /Showing the most recent/);
  const drill = read("app/lib/loadReturnsDrilldown.ts");
  assert.match(drill, /packReturnsDrilldown/);
  assert.match(drill, /dash:\s*["']returns["']/);
  assert.match(drill, /amountLabel:\s*spec\.amountLabel/);
  assert.match(drill, /totalRows:\s*rows\.length/);
  assert.match(drill, /truncated:\s*matching != null && matching > rows\.length/);
  assert.doesNotMatch(drill, /ALTER\s+TABLE/i);
  assert.doesNotMatch(read("app/lib/returnsLib.ts"), /ALTER\s+TABLE/i);
});

test("yb 2026 YTD paging stays on the 400 loaded rows while tiles keep full-set totals", function () {
  const rows = [];
  for (let i = 0; i < 400; i++) {
    rows.push({
      date: "2026-10-01",
      invoice: String(500000 + i),
      customer: "CONTACT ELECTRIC",
      salesman: "H",
      product: "SKU-" + i,
      qty: -1,
      absQty: 1,
      sales: 10,
      gp: 2,
    });
  }
  const packed = packReturnsDrilldown(
    {
      rows: rows,
      totals: { matching: 1498, loaded: 400, returnSales: 88421.55, returnGp: 16204.12 },
    },
    { page: 7, pageSize: 50 }
  );
  assert.equal(packed.totalRows, 400);
  assert.equal(packed.totals.rows, 1498);
  assert.equal(packed.truncated, true);
  assert.equal(packed.rows.length, 50);
  assert.equal(Math.ceil(packed.totalRows / packed.pageSize), 8);
  assert.equal(packed.totals.revenue, 88421.55);
  assert.equal(packed.totals.gp, 16204.12);
  assert.notEqual(packed.totals.revenue, 50 * 10);
  assert.equal(formatDrilldownTotal(undefined, packed.totals.revenue), "$88,421.55");
  assert.equal(formatDrilldownTotal(undefined, packed.totals.gp), "$16,204.12");
});
