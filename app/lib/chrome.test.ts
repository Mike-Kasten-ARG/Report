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
  assert.match(auth, /PROFILE_HREF/);
  assert.match(auth, />Profile</);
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
