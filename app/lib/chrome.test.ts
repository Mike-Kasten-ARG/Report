import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const EMOJI = /[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/;
const root = process.cwd();

const CHROME = [
  "app/components/Sidebar.tsx",
  "app/components/HomeLaunchpad.tsx",
  "app/components/ProductSwitcher.tsx",
  "app/components/ComingSoonPage.tsx",
  "app/cycle-count/page.tsx",
  "app/truck-routing/page.tsx",
  "app/components/admin/AskMikeAdminChrome.tsx",
  "app/components/admin/AskMikeAdminEntry.tsx",
  "app/components/admin/AskMikeAdminPageHeader.tsx",
  "app/components/admin/AskMikeAdminEmptyState.tsx",
  "app/components/admin/AskMikeAdminErrorState.tsx",
  "app/components/CollectionsShell.tsx",
  "app/components/crm/CrmHomepage.tsx",
  "app/components/collections/CollectionsHomepage.tsx",
  "app/components/KPICard.tsx",
  "app/components/SidebarFilters.tsx",
  "app/components/SalesmanFilter.tsx",
  "app/components/AskMike.tsx",
  "app/executive-overview/page.tsx",
  "app/executive-overview/custom/page.tsx",
  "app/components/StatementChrome.tsx",
  "app/components/StatementReconBadge.tsx",
  "app/components/StatementBuilder.tsx",
  "app/components/StatementLayoutPicker.tsx",
  "app/components/BudgetScopeBar.tsx",
  "app/components/BudgetVersionBar.tsx",
  "app/gl-dash/budgets/page.tsx",
  "app/gl-dash/budgets/[id]/page.tsx",
  "app/components/GlAlignBanner.tsx",
  "app/gl-dash/layout.tsx",
];

test("key chrome files have no emoji", function () {
  for (let i = 0; i < CHROME.length; i++) {
    const text = readFileSync(join(root, CHROME[i]), "utf8");
    assert.equal(EMOJI.test(text), false, CHROME[i]);
  }
});

test("Light theme lives on the Themes page, not chrome or the user menu", function () {
  const sidebar = readFileSync(join(root, "app/components/Sidebar.tsx"), "utf8");
  const collections = readFileSync(join(root, "app/components/CollectionsShell.tsx"), "utf8");
  const auth = readFileSync(join(root, "app/components/SidebarAuth.tsx"), "utf8");
  const themes = readFileSync(join(root, "app/settings/themes/page.tsx"), "utf8");
  const header = sidebar.slice(sidebar.indexOf("<header"), sidebar.indexOf("</header>"));
  const collectionsHeader = collections.slice(collections.indexOf("<header"), collections.indexOf("</header>"));
  assert.doesNotMatch(header, /ThemeToggle|setAppearance/);
  assert.doesNotMatch(collectionsHeader, /ThemeToggle|setAppearance/);
  assert.doesNotMatch(auth, /ThemeToggle/);
  assert.doesNotMatch(auth, /Light theme/);
  assert.doesNotMatch(auth, /setAppearance/);
  assert.match(auth, /overflow-x-hidden/);
  assert.match(themes, /name="Light"/);
  assert.match(themes, /setAppearance\("light"\)/);
  assert.doesNotMatch(themes, /ThemeToggle/);
  assert.doesNotMatch(themes, /role="switch"/);
});

test("Ask Mike overlay covers the full viewport", function () {
  const src = readFileSync(join(root, "app/components/AskMike.tsx"), "utf8");
  assert.match(src, /fixed inset-0/);
  assert.match(src, /h-\[100dvh\]/);
  assert.match(src, /absolute inset-0 h-full min-h-\[100dvh\] w-full/);
  assert.doesNotMatch(src, /hidden sm:block flex-1/);
});

test("P0 can import chrome shells from the shared barrel", function () {
  const barrel = readFileSync(join(root, "app/components/chrome/index.ts"), "utf8");
  assert.match(barrel, /CardShell/);
  assert.match(barrel, /KpiCardSkeleton/);
  assert.match(barrel, /CardEmpty/);
  assert.match(barrel, /CardError/);
  assert.match(barrel, /CardLoading/);
});

const NAV_CHROME = [
  "app/components/Sidebar.tsx",
  "app/components/ProductSwitcher.tsx",
  "app/components/CrmChrome.tsx",
  "app/components/CollectionsShell.tsx",
  "app/components/ComingSoonPage.tsx",
  "app/components/admin/AskMikeAdminChrome.tsx",
  "app/components/admin/AskMikeAdminEntry.tsx",
];

function isAllowlistedAccentWhite(line: string): boolean {
  if (!/\btext-white\b/.test(line)) return false;
  return /\bbg-m-accent\b/.test(line) || /\bui-btn-primary\b/.test(line) || /\btext-m-on-accent\b/.test(line);
}

test("nav chrome uses theme text, not hard-coded text-white", function () {
  for (let i = 0; i < NAV_CHROME.length; i++) {
    const file = NAV_CHROME[i];
    const lines = readFileSync(join(root, file), "utf8").split("\n");
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      if (!/\btext-white\b/.test(line)) continue;
      assert.equal(isAllowlistedAccentWhite(line), true, file + ":" + (n + 1) + " " + line.trim());
    }
  }
});

test("Collections mobile top bar keeps the product name and does not cap it to 9rem", function () {
  const collections = readFileSync(join(root, "app/components/CollectionsShell.tsx"), "utf8");
  const switcher = readFileSync(join(root, "app/components/ProductSwitcher.tsx"), "utf8");
  const askHost = readFileSync(join(root, "app/components/CollectionsAskMikeHost.tsx"), "utf8");
  const header = collections.slice(collections.indexOf("lg:hidden"), collections.indexOf("{mobileOpen ?"));
  const aside = collections.slice(collections.indexOf("<aside"), collections.indexOf("</aside>"));
  const mobileAsk = askHost.slice(askHost.indexOf("export function CollectionsAskMikeMobileButton"));
  assert.match(header, /h-14/);
  assert.match(header, /min-w-0/);
  assert.match(header, /hideMark/);
  assert.match(header, /flex min-w-0 flex-1/);
  assert.doesNotMatch(header, /max-w-\[9rem\]/);
  assert.doesNotMatch(header, /sm:max-w-\[11rem\]/);
  assert.doesNotMatch(header, /flex-wrap/);
  assert.doesNotMatch(header, /text-white/);
  assert.match(header, /AskMikeAdminEntry variant="chip" className="shrink-0"/);
  assert.match(header, /DemoChromeCluster compact/);
  assert.match(header, /CollectionsAskMikeMobileButton/);
  assert.doesNotMatch(aside, /max-w-\[9rem\]/);
  assert.match(mobileAsk, /sm:hidden/);
  assert.match(mobileAsk, />AI</);
  assert.match(mobileAsk, /hidden sm:inline/);
  assert.match(mobileAsk, /aria-label="Ask Mike"/);
  assert.match(mobileAsk, /Ask Mike/);

  const trigger = switcher.slice(
    switcher.indexOf("data-testid=\"product-switcher-trigger\""),
    switcher.indexOf("aria-haspopup=\"menu\"")
  );
  assert.match(trigger, /w-full/);
  assert.match(trigger, /max-w-full/);
  assert.match(trigger, /min-w-0/);
  assert.match(trigger, /overflow-hidden/);

  const label = switcher.slice(switcher.indexOf("{showName ?"), switcher.indexOf("{current.label}"));
  assert.match(label, /min-w-0 flex-1 overflow-hidden truncate text-ellipsis/);
  assert.match(label, /flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden/);
  assert.match(switcher, /hideMark \? null/);
});

test("sidebar product mark is Light-visible as black (brightness(0)) and unchanged in Dark", function () {
  const css = readFileSync(join(root, "app/globals.css"), "utf8");
  const switcher = readFileSync(join(root, "app/components/ProductSwitcher.tsx"), "utf8");
  const home = readFileSync(join(root, "app/components/HomeLaunchpad.tsx"), "utf8");
  assert.match(switcher, /BrandMark variant="sidebar"/);
  assert.match(home, /variant="sidebar"/);
  assert.match(css, /\.brand-mark-ink img \{\s*filter: none;/);
  assert.match(css, /html\[data-theme="light"\] \.brand-mark-sidebar img \{\s*filter: brightness\(0\);/);
});
