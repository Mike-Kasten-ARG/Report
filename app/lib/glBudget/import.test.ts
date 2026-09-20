import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { buildXlsxBuffer } from "../writeXlsx";
import {
  collapseValidRows,
  collectHeaderIssues,
  detectPeriodColumns,
  emptyMapping,
  guessMapping,
  lineMapKey,
  mapCsvRows,
  mappingReady,
  normalizeImportTable,
  parseCsv,
  parsePeriodValue,
  readLineMap,
  suggestGlAccount,
  unpivotWideTable,
} from "./csv";
import { parseBudgetFile } from "./parse";
import { parseXlsxTable } from "./xlsx";
import { TEMPLATE_CSV, TEMPLATE_WIDE_CSV } from "./types";
import {
  collapseValidRows as collapseFromBarrel,
  parseBudgetFile as parseFromBarrel,
  parsePeriodValue as periodFromBarrel,
} from "app/lib/glBudget";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function catalog() {
  return {
    accounts: ["4000-100", "5000-200"],
    groups: ["PSI", "PAYROLL"],
    accountRows: [
      { glNum: "4000-100", glDesc: "Net sales", groupCode: "PSI" },
      { glNum: "5000-200", glDesc: "Wages", groupCode: "PAYROLL" },
    ],
    groupRows: [
      { code: "PSI", desc: "Product sales" },
      { code: "PAYROLL", desc: "Payroll" },
    ],
  };
}

test("glBudget barrel exports parse + period helpers for later slices", function () {
  assert.equal(typeof parseFromBarrel, "function");
  assert.equal(typeof collapseFromBarrel, "function");
  assert.equal(periodFromBarrel("P03"), 3);
});

test("guessMapping reads common budget headers", function () {
  const mapping = guessMapping(["Budget", "FY", "Account", "Month", "Amount"]);
  assert.equal(mapping.budgetName, "Budget");
  assert.equal(mapping.fiscalYear, "FY");
  assert.equal(mapping.glNum, "Account");
  assert.equal(mapping.period, "Month");
  assert.equal(mapping.amount, "Amount");
  assert.equal(mappingReady(mapping, false, false), true);
});

test("parseCsv + mapCsvRows imports the long template", function () {
  const table = parseCsv(TEMPLATE_CSV);
  const mapping = guessMapping(table.headers);
  const preview = mapCsvRows(table, mapping, {
    catalog: { accounts: catalog().accounts, groups: catalog().groups },
    accountRows: catalog().accountRows,
    groupRows: catalog().groupRows,
  });
  assert.equal(preview.validCount, 3);
  assert.equal(preview.errorCount, 0);
  assert.equal(preview.rows[0].glNum, "4000-100");
  assert.equal(preview.rows[0].period, 1);
  assert.equal(preview.rows[2].groupCode, "PAYROLL");
});

test("unknown accounts are errors until the line is mapped", function () {
  const table = parseCsv("gl_num,period,amount\n9999,1,10\n4000-100,1,20\n");
  const mapping = guessMapping(table.headers);
  const preview = mapCsvRows(table, mapping, {
    fallbackBudgetName: "Ops",
    fallbackFiscalYear: "2026",
    catalog: { accounts: catalog().accounts, groups: catalog().groups },
    accountRows: catalog().accountRows,
  });
  assert.equal(preview.unknownCount, 1);
  assert.equal(preview.validCount, 1);
  assert.equal(preview.errorCount, 1);
  assert.ok(preview.rows[0].errors.some(function (msg) {
    return msg.indexOf("Unknown GL account") >= 0;
  }));
  const mapped = mapCsvRows(table, mapping, {
    fallbackBudgetName: "Ops",
    fallbackFiscalYear: "2026",
    catalog: { accounts: catalog().accounts, groups: catalog().groups },
    accountRows: catalog().accountRows,
    lineMap: {
      "9999": {
        sourceKey: "9999",
        sourceLabel: "9999",
        glNum: "5000-200",
        groupCode: "PAYROLL",
        glDesc: "Wages",
        match: "manual",
      },
    },
  });
  assert.equal(mapped.unknownCount, 0);
  assert.equal(mapped.validCount, 2);
  assert.equal(mapped.rows[0].glNum, "5000-200");
});

test("duplicate lines warn and collapseValidRows sums amounts", function () {
  const table = parseCsv("gl_num,period,amount\n4000-100,1,10\n4000-100,1,15\n");
  const mapping = guessMapping(table.headers);
  const preview = mapCsvRows(table, mapping, {
    fallbackBudgetName: "Ops",
    fallbackFiscalYear: "2026",
    catalog: { accounts: catalog().accounts, groups: catalog().groups },
  });
  assert.equal(preview.duplicateCount, 1);
  assert.equal(preview.validCount, 2);
  assert.ok(preview.rows[1].warnings.some(function (msg) {
    return msg.indexOf("Duplicate") >= 0;
  }));
  const collapsed = collapseValidRows(preview);
  assert.equal(collapsed.length, 1);
  assert.equal(collapsed[0].amount, 25);
});

test("header issues fire when required columns are missing", function () {
  const issues = collectHeaderIssues(["foo", "bar"], emptyMapping(), [], false, false);
  const kinds = issues.map(function (row) {
    return row.kind;
  });
  assert.ok(kinds.indexOf("header") >= 0);
  assert.ok(issues.some(function (row) {
    return /GL account/i.test(row.message);
  }));
  assert.ok(issues.some(function (row) {
    return /period/i.test(row.message);
  }));
  assert.ok(issues.some(function (row) {
    return /amount/i.test(row.message);
  }));
});

test("wide month columns unpivot into fiscal periods 1-12", function () {
  const table = parseCsv(TEMPLATE_WIDE_CSV);
  const mapping = guessMapping(table.headers);
  const periodColumns = detectPeriodColumns(table.headers, mapping);
  assert.equal(periodColumns.length, 12);
  assert.equal(periodColumns[0].period, 1);
  assert.equal(periodColumns[11].period, 12);
  const normalized = normalizeImportTable(table, mapping, { fallbackBudget: false, fallbackYear: false });
  assert.equal(normalized.layout, "wide");
  assert.equal(normalized.mapping.period, "period");
  assert.equal(normalized.mapping.amount, "amount");
  const long = unpivotWideTable(table, periodColumns);
  assert.equal(long.rows.length, 24);
  const preview = mapCsvRows(normalized.table, normalized.mapping, {
    catalog: { accounts: catalog().accounts, groups: catalog().groups },
    layout: "wide",
    periodColumns: periodColumns,
  });
  assert.equal(preview.validCount, 24);
  assert.equal(preview.layout, "wide");
  assert.equal(mappingReady(normalized.mapping, false, false, periodColumns), true);
});

test("suggestGlAccount matches catalog numbers and aliases", function () {
  const byNum = suggestGlAccount("4000-100", { accounts: catalog().accountRows, groups: catalog().groupRows });
  assert.equal(byNum.match, "exact");
  assert.equal(byNum.glNum, "4000-100");
  const byName = suggestGlAccount("Net sales", { accounts: catalog().accountRows, groups: catalog().groupRows });
  assert.equal(byName.match, "alias");
  assert.equal(byName.glNum, "4000-100");
  const miss = suggestGlAccount("Coffee", { accounts: catalog().accountRows, groups: catalog().groupRows });
  assert.equal(miss.match, "unmapped");
});

test("line map key normalizes labels", function () {
  assert.equal(lineMapKey("4000-100"), lineMapKey("4000 100"));
  assert.equal(lineMapKey("Net Sales"), "net sales");
  const parsed = readLineMap({
    "net sales": { sourceLabel: "Net Sales", glNum: "4000-100", match: "alias" },
  });
  assert.equal(parsed["net sales"].glNum, "4000-100");
});

test("parsePeriodValue accepts the same 1-12 grain as ReportingPeriod", function () {
  assert.equal(parsePeriodValue("3"), 3);
  assert.equal(parsePeriodValue("P03"), 3);
  assert.equal(parsePeriodValue("March"), 3);
  assert.equal(parsePeriodValue("2026-03"), 3);
  assert.equal(parsePeriodValue("13"), null);
});

test("xlsx round-trip through the existing writer", function () {
  const buf = buildXlsxBuffer({
    sheetName: "Budget",
    columns: [
      { key: "gl_num", label: "gl_num" },
      { key: "period", label: "period", format: "number" },
      { key: "amount", label: "amount", format: "number" },
    ],
    rows: [
      { gl_num: "4000-100", period: 1, amount: 125000 },
      { gl_num: "5000-200", period: 2, amount: 80000 },
    ],
  });
  const table = parseXlsxTable(buf);
  assert.deepEqual(table.headers, ["gl_num", "period", "amount"]);
  assert.equal(table.rows.length, 2);
  assert.equal(table.rows[0][0], "4000-100");
  assert.equal(table.rows[0][2], "125000");
  const parsed = parseBudgetFile({ buffer: buf, fileName: "budget.xlsx" });
  assert.equal(parsed.source, "xlsx");
  const preview = mapCsvRows(parsed.table, guessMapping(parsed.table.headers), {
    fallbackBudgetName: "Ops",
    fallbackFiscalYear: "2026",
    catalog: { accounts: catalog().accounts, groups: catalog().groups },
  });
  assert.equal(preview.validCount, 2);
});

test("parseBudgetFile rejects old xls and pasted zip bytes", function () {
  const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  assert.throws(function () {
    parseBudgetFile({ buffer: ole, fileName: "old.xls" });
  }, /xlsx or CSV/);
  assert.throws(function () {
    parseBudgetFile({ text: "PK\u0003\u0004not-a-sheet", fileName: "budget.xlsx" });
  }, /Upload the \.xlsx/);
});

test("partial success keeps valid rows when others fail", function () {
  const table = parseCsv("gl_num,period,amount\n4000-100,1,10\nnope,1,5\n4000-100,2,20\n");
  const preview = mapCsvRows(table, guessMapping(table.headers), {
    fallbackBudgetName: "Ops",
    fallbackFiscalYear: "2026",
    catalog: { accounts: catalog().accounts, groups: catalog().groups },
  });
  assert.equal(preview.validCount, 2);
  assert.equal(preview.errorCount, 1);
  const collapsed = collapseValidRows(preview);
  assert.equal(collapsed.length, 2);
  assert.equal(collapsed[0].amount + collapsed[1].amount, 30);
});

test("BI budget import never ALTER/CREATE nte_*", function () {
  const files = [
    "app/lib/glBudget/schema.ts",
    "app/lib/glBudget/schema.sql",
    "app/lib/glBudget/store.ts",
    "app/lib/glBudget/csv.ts",
    "app/lib/glBudget/parse.ts",
    "app/api/gl/budgets/import/route.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(join(root, files[i]), "utf8");
    assert.doesNotMatch(src, /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?nte_/i);
    assert.doesNotMatch(src, /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?nte_/i);
  }
});
