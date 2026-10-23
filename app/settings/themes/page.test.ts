import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COLOR_SCHEMES, isThemeId } from "../../lib/theme/schemes";

test("Themes page adds Light to the picker without making it a color scheme", function () {
  const page = readFileSync(join(process.cwd(), "app/settings/themes/page.tsx"), "utf8");
  const provider = readFileSync(join(process.cwd(), "app/components/ThemeProvider.tsx"), "utf8");
  const auth = readFileSync(join(process.cwd(), "app/components/SidebarAuth.tsx"), "utf8");
  const sidebar = readFileSync(join(process.cwd(), "app/components/Sidebar.tsx"), "utf8");
  const collections = readFileSync(join(process.cwd(), "app/components/CollectionsShell.tsx"), "utf8");

  assert.equal(isThemeId("light"), false);
  assert.equal(
    COLOR_SCHEMES.some(function (scheme) {
      return scheme.id === "light" || scheme.name === "Light";
    }),
    false
  );

  assert.match(page, /name="Light"/);
  assert.match(page, /LIGHT_THEME_TOKENS/);
  assert.match(page, /setAppearance\("light"\)/);
  assert.match(page, /appearance === "light"/);
  assert.match(page, /setTheme\(scheme\.id\)/);
  assert.match(page, /!lightSelected && scheme\.id === themeId/);
  assert.match(page, /font-semibold text-m-text/);
  assert.doesNotMatch(page, /font-semibold text-white/);
  assert.doesNotMatch(page, /ThemeToggle/);
  assert.doesNotMatch(page, /role="switch"/);
  assert.doesNotMatch(page, /Light or dark appearance is a separate control/);

  const lightIdx = page.indexOf('name="Light"');
  const schemeIdx = page.indexOf("schemes.map");
  assert.ok(lightIdx >= 0 && schemeIdx > lightIdx, "Light card comes before color schemes");

  assert.match(provider, /persistAppearance\("dark"\)/);
  assert.match(provider, /applyThemeToDocument\(next,\s*"dark"\)/);
  assert.match(provider, /persistAppearance\(next\)/);
  assert.doesNotMatch(provider, /JSON\.stringify\(\{[^}]*appearance/);

  assert.doesNotMatch(auth, /ThemeToggle/);
  assert.doesNotMatch(sidebar, /ThemeToggle/);
  assert.doesNotMatch(collections, /ThemeToggle/);
});
