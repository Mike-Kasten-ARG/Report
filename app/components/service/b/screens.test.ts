import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("pricebook save errors stay on the form; load keeps the Retry banner", function () {
  const src = read("app/components/service/pricebook/PricebookScreen.tsx");
  assert.match(src, /saveError/);
  assert.match(src, /FormSaveError/);
  assert.match(src, /setSaveError\(json\.error/);
  assert.doesNotMatch(src, /setError\(json\.error/);
  assert.match(src, /onRetry=\{load\}/);
  assert.match(src, /Couldn't load/);
});

test("BOM editor matches prototype screen 12 columns, part price, labor, and qty stepper", function () {
  const src = read("app/components/service/pricebook/PricebookScreen.tsx");
  assert.match(src, />Component</);
  assert.match(src, />SKU</);
  assert.match(src, />Qty</);
  assert.match(src, />Part</);
  assert.match(src, />Labor h</);
  assert.match(src, />Labor \$</);
  assert.match(src, />Repair</);
  assert.match(src, /formatMoney\(line\.partPrice\)/);
  assert.match(src, /aria-label="Decrease qty"/);
  assert.match(src, /aria-label="Increase qty"/);
});

test("import preview shows mapped fields instead of raw JSON", function () {
  const src = read("app/components/service/import/ImportWizard.tsx");
  assert.match(src, /previewSummary/);
  assert.doesNotMatch(src, /JSON\.stringify\(row\.values\)/);
});

test("import done step shows X of Y imported plus row errors; recent batches show Partial (X of Y)", function () {
  const src = read("app/components/service/import/ImportWizard.tsx");
  assert.match(src, /result\.imported\} of \{result\.total\} imported/);
  assert.match(src, /result\.errors\.map/);
  assert.match(src, /Row \{row\.row\}: \{row\.message\}/);
  assert.match(src, /Partial \(" \+ imported \+ " of " \+ total \+ "\)/);
  assert.doesNotMatch(src, /Partial — import stopped because it ran too long/);
});

test("equipment serials expose the full value at 390 via title", function () {
  const src = read("app/components/service/customers/EquipmentTable.tsx");
  assert.match(src, /title=\{row\.serial/);
  assert.match(src, /truncate/);
});
