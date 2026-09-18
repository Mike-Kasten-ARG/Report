import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { COLLECTIONS_PRODUCT_NAME, CRM_PRODUCT_NAME, PRODUCT_NAME } from "../brand";
import { COLLECTIONS_NAV } from "../collections/routes";
import { CRM_NAV } from "../crm/nav";
import { NAV_SECTIONS, SETTINGS_TAB_ID, tabIdForPagePath } from "../nav/tabs";
import { ASK_MIKE_FIRST_ARTICLE } from "./askMikeFirst";
import {
  HELP_ASK_MIKE_FIRST_SLUG,
  HELP_ASK_MIKE_MODULE_ID,
  HELP_BASE_PATH,
  HELP_MODULES,
  canonicalHelpModuleId,
  featuredHelpLocation,
  helpArticleHref,
  helpModuleById,
  helpModuleHref,
  helpModuleNames,
  resolveHelpLocation,
} from "./catalog";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("Workspace Help is a Workspace subtab under /settings", function () {
  const workspace = NAV_SECTIONS.filter(function (section) {
    return section.id === SETTINGS_TAB_ID;
  })[0];
  assert.ok(workspace);
  assert.deepEqual(
    workspace.subtabs.map(function (tab) {
      return tab.name;
    }),
    ["Themes", "Data freshness", "Audit Trail", "Help"]
  );
  assert.equal(workspace.subtabs[3].path, HELP_BASE_PATH);
  assert.equal(tabIdForPagePath(HELP_BASE_PATH), SETTINGS_TAB_ID);
  assert.equal(tabIdForPagePath(helpArticleHref(HELP_ASK_MIKE_MODULE_ID, HELP_ASK_MIKE_FIRST_SLUG)), SETTINGS_TAB_ID);
});

test("Help modules are the three live products — Ask Mike BI, CRM, Collections", function () {
  assert.deepEqual(helpModuleNames(), [PRODUCT_NAME, CRM_PRODUCT_NAME, COLLECTIONS_PRODUCT_NAME]);
  assert.deepEqual(
    HELP_MODULES.map(function (row) {
      return row.id;
    }),
    ["bi", "crm", "collections"]
  );
  assert.equal(HELP_MODULES.length, 3);
  assert.equal(helpModuleNames().indexOf("Master Settings"), -1);
  assert.equal(helpModuleNames().indexOf("Hermes B2B"), -1);
  assert.equal(helpModuleNames().indexOf("GTown Alum"), -1);
  assert.equal(helpModuleById("invoice-dash"), null);
});

test("Ask Mike First is the featured article under Ask Mike BI", function () {
  const featured = featuredHelpLocation();
  assert.equal(featured.module.id, "bi");
  assert.equal(featured.module.name, PRODUCT_NAME);
  assert.equal(featured.article.slug, HELP_ASK_MIKE_FIRST_SLUG);
  assert.equal(featured.article.title, "Ask Mike First");
  assert.equal(featured.article.featured, true);
  assert.equal(ASK_MIKE_FIRST_ARTICLE.sections.length >= 8, true);
  assert.ok(
    ASK_MIKE_FIRST_ARTICLE.sections.some(function (section) {
      return section.id === "when-to-escalate";
    })
  );
  assert.equal(helpArticleHref("bi", HELP_ASK_MIKE_FIRST_SLUG), "/settings/help/bi/ask-mike-first");
  assert.equal(canonicalHelpModuleId("ask-mike"), "bi");
  assert.equal(helpArticleHref("ask-mike", "ask-mike-first"), "/settings/help/bi/ask-mike-first");

  const bi = helpModuleById("bi");
  assert.ok(bi);
  assert.equal(bi.articles[0].slug, "ask-mike-first");
  assert.equal(helpModuleById("ask-mike")?.id, "bi");
  assert.equal(resolveHelpLocation()?.article.slug, "ask-mike-first");
  assert.equal(resolveHelpLocation("bi")?.article.slug, "ask-mike-first");
  assert.equal(resolveHelpLocation("ask-mike", "ask-mike-first")?.module.name, PRODUCT_NAME);
  assert.equal(resolveHelpLocation("not-a-module"), null);
  assert.equal(resolveHelpLocation("bi", "missing"), null);
});

test("each Help product has an articles array so later docs can append", function () {
  for (let i = 0; i < HELP_MODULES.length; i++) {
    const module = HELP_MODULES[i];
    assert.ok(module.articles.length >= 1, module.id + " needs at least one article");
    assert.equal(helpModuleHref(module.id), HELP_BASE_PATH + "/" + module.id);
    const first = module.articles[0];
    assert.ok(first.slug);
    assert.ok(first.sections.length >= 1);
  }
  const bi = helpModuleById("bi");
  assert.ok(bi);
  assert.ok(
    bi.screens.some(function (row) {
      return row.path === "/invoice-dash/overview";
    })
  );
  const crm = helpModuleById("crm");
  assert.ok(crm);
  assert.deepEqual(
    crm.screens.map(function (row) {
      return row.path;
    }),
    CRM_NAV.map(function (row) {
      return row.path;
    })
  );
  const collections = helpModuleById("collections");
  assert.ok(collections);
  assert.deepEqual(
    collections.screens.map(function (row) {
      return row.path;
    }),
    COLLECTIONS_NAV.map(function (row) {
      return row.path;
    })
  );
});

test("Ask Mike First is end-user copy and Help stays off product-auth / Hermes", function () {
  const article = read("app/lib/help/askMikeFirst.ts");
  const catalog = read("app/lib/help/catalog.ts");
  const desk = read("app/settings/help/HelpDesk.tsx");
  const page = read("app/settings/help/page.tsx");
  assert.match(article, /Ask Mike First/);
  assert.match(article, /When to ask Mike first/);
  assert.match(article, /When to escalate/);
  assert.match(article, /Predict/);
  assert.match(article, /Voice/);
  assert.match(article, /Troubleshooting/);
  assert.doesNotMatch(article, /Hermes/i);
  assert.doesNotMatch(article, /GTown/i);
  assert.doesNotMatch(article, /OPENAI_API_KEY/);
  assert.doesNotMatch(article, /NTE_/);
  assert.doesNotMatch(catalog, /productAccess|canAccessProduct|gatedProductId/);
  assert.doesNotMatch(catalog, /Hermes/i);
  assert.match(desk, /Workspace/);
  assert.match(desk, /Help modules/);
  assert.match(page, /HelpDesk/);
  assert.doesNotMatch(desk + page + article, /Hermes/i);
});
