import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { COLLECTIONS_NAV } from "../collections/routes";
import { CRM_NAV } from "../crm/nav";
import { ASK_MIKE_TAB_ID, MASTER_SETTINGS_TAB_ID, NAV_SECTIONS, SETTINGS_TAB_ID, tabIdForPagePath } from "../nav/tabs";
import { PRODUCTS } from "../products";
import { ASK_MIKE_FIRST_ARTICLE } from "./askMikeFirst";
import {
  HELP_ASK_MIKE_FIRST_SLUG,
  HELP_ASK_MIKE_MODULE_ID,
  HELP_BASE_PATH,
  HELP_MODULES,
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

test("Help modules follow live nav and products — no invented names", function () {
  const names = helpModuleNames();
  assert.equal(names[0], "Ask Mike");
  assert.equal(HELP_MODULES[0].id, ASK_MIKE_TAB_ID);

  const navNames: string[] = [];
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    if (NAV_SECTIONS[i].id === MASTER_SETTINGS_TAB_ID) continue;
    navNames.push(NAV_SECTIONS[i].name);
  }
  const crm = PRODUCTS.filter(function (row) {
    return row.id === "crm";
  })[0];
  const collections = PRODUCTS.filter(function (row) {
    return row.id === "collections";
  })[0];
  assert.ok(crm);
  assert.ok(collections);
  assert.deepEqual(names.slice(1, 1 + navNames.length), navNames);
  assert.equal(names[names.length - 2], crm.label);
  assert.equal(names[names.length - 1], collections.label);
  assert.equal(names.indexOf("Master Settings"), -1);
  assert.equal(names.indexOf("Hermes B2B"), -1);
  assert.equal(names.indexOf("GTown Alum"), -1);
});

test("Ask Mike First is the featured article under the Ask Mike module", function () {
  const featured = featuredHelpLocation();
  assert.equal(featured.module.id, HELP_ASK_MIKE_MODULE_ID);
  assert.equal(featured.article.slug, HELP_ASK_MIKE_FIRST_SLUG);
  assert.equal(featured.article.title, "Ask Mike First");
  assert.equal(featured.article.featured, true);
  assert.equal(ASK_MIKE_FIRST_ARTICLE.sections.length >= 8, true);
  assert.ok(helpArticleHref(HELP_ASK_MIKE_MODULE_ID, HELP_ASK_MIKE_FIRST_SLUG).indexOf("/settings/help/ask-mike/ask-mike-first") === 0);

  const ask = helpModuleById("ask-mike");
  assert.ok(ask);
  assert.equal(ask.articles.length, 1);
  assert.equal(ask.articles[0].slug, "ask-mike-first");
  assert.equal(resolveHelpLocation()?.article.slug, "ask-mike-first");
  assert.equal(resolveHelpLocation("ask-mike")?.article.slug, "ask-mike-first");
  assert.equal(resolveHelpLocation("ask-mike", "ask-mike-first")?.article.title, "Ask Mike First");
  assert.equal(resolveHelpLocation("not-a-module"), null);
  assert.equal(resolveHelpLocation("ask-mike", "missing"), null);
});

test("each Help module has an articles array so later docs can append", function () {
  for (let i = 0; i < HELP_MODULES.length; i++) {
    const module = HELP_MODULES[i];
    assert.ok(module.articles.length >= 1, module.id + " needs at least one article");
    assert.equal(helpModuleHref(module.id), HELP_BASE_PATH + "/" + module.id);
    const first = module.articles[0];
    assert.ok(first.slug);
    assert.ok(first.sections.length >= 1);
  }
  const invoice = helpModuleById("invoice-dash");
  assert.ok(invoice);
  assert.ok(
    invoice.screens.some(function (row) {
      return row.path === "/invoice-dash/variance";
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

test("Ask Mike First is end-user copy and Help pages stay under Workspace", function () {
  const article = read("app/lib/help/askMikeFirst.ts");
  const desk = read("app/settings/help/HelpDesk.tsx");
  const page = read("app/settings/help/page.tsx");
  assert.match(article, /Ask Mike First/);
  assert.match(article, /When to ask Mike first/);
  assert.match(article, /Troubleshooting/);
  assert.doesNotMatch(article, /Hermes/i);
  assert.doesNotMatch(article, /GTown/i);
  assert.doesNotMatch(article, /OPENAI_API_KEY/);
  assert.doesNotMatch(article, /TODO\(backend\)/);
  assert.match(desk, /Workspace/);
  assert.match(desk, /Help modules/);
  assert.match(page, /HelpDesk/);
  assert.doesNotMatch(desk + page + article, /Hermes/i);
});
