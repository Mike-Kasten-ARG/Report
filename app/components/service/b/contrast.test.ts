import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { COLOR_SCHEMES } from "../../../lib/theme/schemes";
import { contrastRatio, LIGHT_THEME_TOKENS, lightTokensForScheme } from "../../../lib/theme/appearance";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

test("all 11 workspace accents: body copy on B uses text-m-text because several miss 4.5:1", function () {
  assert.equal(COLOR_SCHEMES.length, 11);
  const misses: string[] = [];
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    const scheme = COLOR_SCHEMES[i];
    const dark = contrastRatio(scheme.tokens.accent, scheme.tokens.card);
    const light = lightTokensForScheme(scheme.tokens);
    const lightRatio = contrastRatio(light.accent, LIGHT_THEME_TOKENS.card);
    if (dark < 4.5) misses.push(scheme.id + " dark " + dark.toFixed(2));
    if (lightRatio < 4.5) misses.push(scheme.id + " light " + lightRatio.toFixed(2));
  }
  assert.ok(misses.length > 0, "expected at least one accent to miss 4.5:1 so the text-m-text switch stays justified; misses=" + misses.join(", "));

  const files = [
    "app/components/service/customers/EquipmentTable.tsx",
    "app/components/service/customers/CustomerDetail.tsx",
    "app/components/service/customers/CustomersList.tsx",
    "app/components/service/b/_ui.tsx",
    "app/components/service/pricebook/PricebookPicker.tsx",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(join(root, files[i]), "utf8");
    assert.doesNotMatch(src, /className="[^"]*text-m-accent/, files[i] + " still colors body copy with text-m-accent (" + misses.join("; ") + ")");
  }
});
