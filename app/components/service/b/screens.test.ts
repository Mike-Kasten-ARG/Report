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

test("pricebook hides cost columns and labor-cost tiles when the payload is stripped", function () {
  const src = read("app/components/service/pricebook/PricebookScreen.tsx");
  assert.match(src, /const showCost = Object\.prototype\.hasOwnProperty\.call\(settings, "laborCost"\)/);
  assert.match(src, /\{showCost \? <th className=\{thClass\}>Cost<\/th> : null\}/);
  assert.match(src, /Labor cost \(burdened\)/);
  assert.match(src, /Target margin/);
  assert.match(src, /\{showCost \?\s*\(\s*<input className=\{inputClass\} placeholder="Cost"/);
  assert.match(src, /\{showCost \?\s*\(\s*<td className=\{tdClass\}><input className=\{inputClass \+ " w-24"\} defaultValue=\{row\.cost\}/);
});

test("settings admin UI toggles View cost & margin per technician", function () {
  const src = read("app/components/service/settings/SettingsView.tsx");
  assert.match(src, /View cost &amp; margin/);
  assert.match(src, /onToggleCostMargin/);
  assert.match(src, /viewCostMargin: !tech\.viewCostMargin/);
  assert.match(src, /showCostMargin/);
  assert.match(src, /Default \(On\)/);
  assert.match(src, /Default \(Off\)/);
  assert.match(src, /viewCostMarginExplicit/);
  assert.match(src, /overflow-x-auto/);
  assert.match(src, /min-w-\[40rem\]/);
  assert.match(src, /onResetCostMargin/);
  assert.match(src, /Reset to default/);
  assert.match(src, /viewCostMargin: null/);
  assert.match(src, /tech\.userId/);
  assert.match(src, /Link a login first/);
  assert.match(
    src,
    /A soft-deleted technician row keeps denying cost &amp; margin changes until it is unlinked or its role is changed/
  );
  assert.match(
    src,
    /Name<\/th>[\s\S]*View cost &amp; margin[\s\S]*Trade<\/th>/
  );
});

test("estimate totals and option cards hide cost\/margin when keys are absent", function () {
  const totals = read("app/components/service/estimates/TotalsPanel.tsx");
  const cards = read("app/components/service/estimates/OptionCards.tsx");
  assert.match(totals, /const showCost = Object\.prototype\.hasOwnProperty\.call\(t, "cost"\)/);
  assert.match(totals, /Your cost \(parts \+ labor\)/);
  assert.match(cards, /Object\.prototype\.hasOwnProperty\.call\(option\.totals, "margin"\)/);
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
