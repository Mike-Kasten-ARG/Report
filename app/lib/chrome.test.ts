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

test("inline product label hides under 430px so Admin does not overlap", function () {
  const switcher = readFileSync(join(root, "app/components/ProductSwitcher.tsx"), "utf8");
  assert.match(switcher, /max-\[429px\]:hidden/);
  const sidebar = readFileSync(join(root, "app/components/Sidebar.tsx"), "utf8");
  const header = sidebar.slice(sidebar.indexOf("<header"), sidebar.indexOf("</header>"));
  assert.match(header, /ProductSwitcher variant="inline"/);
  assert.match(header, /AskMikeAdminEntry variant="chip"/);
});

test("mobile header keeps the Light theme switch out of the brand row", function () {
  const sidebar = readFileSync(join(root, "app/components/Sidebar.tsx"), "utf8");
  const collections = readFileSync(join(root, "app/components/CollectionsShell.tsx"), "utf8");
  const auth = readFileSync(join(root, "app/components/SidebarAuth.tsx"), "utf8");
  const header = sidebar.slice(sidebar.indexOf("<header"), sidebar.indexOf("</header>"));
  const collectionsHeader = collections.slice(collections.indexOf("<header"), collections.indexOf("</header>"));
  assert.doesNotMatch(header, /ThemeToggle/);
  assert.doesNotMatch(collectionsHeader, /ThemeToggle/);
  assert.match(auth, /aria-label="Light theme"|ThemeToggle/);
  assert.match(auth, /<ThemeToggle \/>/);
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
