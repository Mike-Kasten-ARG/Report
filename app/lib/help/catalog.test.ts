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
import { BI_HELP_ARTICLE_SLUGS, BI_HELP_ARTICLES, BI_HELP_LOCKED_SLUGS } from "./bi";
import { COLLECTIONS_HELP_ARTICLES, COLLECTIONS_HELP_SLUGS } from "./collectionsArticles";
import { CRM_HELP_ARTICLE_SLUGS, CRM_HELP_ARTICLES } from "./crm";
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
    ["Themes", "Data Freshness", "Audit Trail", "Help"]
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

test("Collections Help articles live under /settings/help/collections and match the desks", function () {
  const collections = helpModuleById("collections");
  assert.ok(collections);
  assert.deepEqual(
    collections.articles.map(function (article) {
      return article.slug;
    }),
    COLLECTIONS_HELP_SLUGS.slice()
  );
  assert.equal(collections.articles.length, 10);
  assert.equal(collections.articles[0].slug, "landing");
  assert.equal(collections.articles[0].featured, true);
  assert.equal(collections.openHref, "/collections");
  assert.equal(resolveHelpLocation("collections")?.article.slug, "landing");
  assert.equal(helpArticleHref("collections", "landing"), "/settings/help/collections/landing");
  assert.equal(helpArticleHref("collections", "aging"), "/settings/help/collections/aging");
  assert.equal(helpArticleHref("collections", "letters"), "/settings/help/collections/letters");
  assert.equal(helpArticleHref("collections", "letter-types"), "/settings/help/collections/letter-types");
  assert.equal(helpArticleHref("collections", "letterhead"), "/settings/help/collections/letterhead");
  assert.equal(helpArticleHref("collections", "task-list"), "/settings/help/collections/task-list");
  assert.equal(helpArticleHref("collections", "collectors"), "/settings/help/collections/collectors");
  assert.equal(helpArticleHref("collections", "notes-promises"), "/settings/help/collections/notes-promises");
  assert.equal(helpArticleHref("collections", "over-promise"), "/settings/help/collections/over-promise");
  assert.equal(helpArticleHref("collections", "ask-mike"), "/settings/help/collections/ask-mike");
  assert.equal(resolveHelpLocation("collections", "ask-mike")?.article.title, "Ask Mike for Collections");
  assert.equal(resolveHelpLocation("bi")?.article.slug, "ask-mike-first");
  assert.equal(helpModuleById("bi")?.articles[0].slug, "ask-mike-first");

  for (let i = 0; i < COLLECTIONS_HELP_ARTICLES.length; i++) {
    const article = COLLECTIONS_HELP_ARTICLES[i];
    assert.ok(article.sections.length >= 5, article.slug + " needs full end-user sections");
    assert.ok(
      article.sections.some(function (section) {
        return section.id === "troubleshooting" || section.id === "what-it-cannot" || section.id === "tips";
      }),
      article.slug + " needs how-to / limits / troubleshooting"
    );
  }
});

test("Collections Help is end-user copy and stays off Hermes / NTE / BI-CRM rewrites", function () {
  const articles = read("app/lib/help/collectionsArticles.ts");
  const catalog = read("app/lib/help/catalog.ts");
  const askMikeFirst = read("app/lib/help/askMikeFirst.ts");
  assert.match(articles, /Collections landing/);
  assert.match(articles, /Aging Dashboard/);
  assert.match(articles, /Collection letters/);
  assert.match(articles, /Letter types/);
  assert.match(articles, /Document settings/);
  assert.match(articles, /Task List/);
  assert.match(articles, /Collectors/);
  assert.match(articles, /Notes and promises/);
  assert.match(articles, /Exceeding promise/);
  assert.match(articles, /Ask Mike for Collections/);
  assert.match(articles, /When to ask Mike first/);
  assert.match(articles, /Collections stays on Ask only/);
  assert.match(articles, /Open AR \$/);
  assert.match(articles, /Print packs/);
  assert.doesNotMatch(articles, /Past due \$/);
  assert.doesNotMatch(articles, /Letters sent/);
  assert.doesNotMatch(articles, /Hermes/i);
  assert.doesNotMatch(articles, /GTown/i);
  assert.doesNotMatch(articles, /OPENAI_API_KEY/);
  assert.doesNotMatch(articles, /NTE_/);
  assert.doesNotMatch(articles, /Coder \d/);
  assert.doesNotMatch(catalog, /Hermes/i);
  assert.match(askMikeFirst, /Ask Mike First/);
  assert.equal(helpModuleById("crm")?.id, "crm");
});

test("CRM Help catalog is the planned /settings/help/crm/… articles", function () {
  const crm = helpModuleById("crm");
  assert.ok(crm);
  assert.deepEqual(
    crm.articles.map(function (article) {
      return article.slug;
    }),
    CRM_HELP_ARTICLE_SLUGS.slice()
  );
  assert.equal(crm.articles.length, 13);
  assert.equal(helpArticleHref("crm", "coaching"), "/settings/help/crm/coaching");
  assert.equal(crm.articles[0].slug, "overview");
  assert.equal(crm.articles[0].featured, true);
  assert.equal(resolveHelpLocation("crm")?.article.slug, "overview");
  assert.equal(helpArticleHref("crm", "accounts"), "/settings/help/crm/accounts");
  assert.equal(helpArticleHref("crm", "contacts"), "/settings/help/crm/contacts");
  assert.equal(helpArticleHref("crm", "prospects"), "/settings/help/crm/prospects");
  assert.equal(helpArticleHref("crm", "open-opps"), "/settings/help/crm/open-opps");
  assert.equal(helpArticleHref("crm", "quotes"), "/settings/help/crm/quotes");
  assert.equal(helpArticleHref("crm", "audit"), "/settings/help/crm/audit");
  assert.equal(helpArticleHref("crm", "today"), "/settings/help/crm/today");
  assert.equal(helpArticleHref("crm", "near-me"), "/settings/help/crm/near-me");
  assert.equal(helpArticleHref("crm", "variance"), "/settings/help/crm/variance");
  assert.equal(helpArticleHref("crm", "email-calendar"), "/settings/help/crm/email-calendar");
  assert.equal(helpArticleHref("crm", "ask-mike-predict"), "/settings/help/crm/ask-mike-predict");
  for (let i = 0; i < CRM_HELP_ARTICLES.length; i++) {
    const article = CRM_HELP_ARTICLES[i];
    assert.ok(article.sections.length >= 6, article.slug + " needs full Ask Mike First-style sections");
    assert.ok(resolveHelpLocation("crm", article.slug));
  }
  assert.equal(helpModuleById("bi")?.articles.length, EXPECTED_BI_SLUGS.length);
  assert.equal(helpModuleById("collections")?.articles[0].slug, "landing");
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

const EXPECTED_BI_SLUGS = [
  "ask-mike-first",
  "morning-brief",
  "invoice-dash",
  "scorecards",
  "customer-360",
  "vendor-360",
  "salesman-360",
  "product-360",
  "product-line-360",
  "ask-mike-predict-voice",
  "workspace",
  "filters-tenants",
  "returns-dash",
  "gl-dash",
  "ar-ap-dash",
  "open-order-dash",
  "inventory-dash",
  "operations-dash",
  "purchasing-dash",
  "mikes-builder",
];

test("Ask Mike BI Help is a full catalog on /settings/help/bi/…", function () {
  const bi = helpModuleById("bi");
  assert.ok(bi);
  assert.deepEqual(
    bi.articles.map(function (article) {
      return article.slug;
    }),
    EXPECTED_BI_SLUGS
  );
  assert.deepEqual(BI_HELP_ARTICLE_SLUGS, EXPECTED_BI_SLUGS);
  assert.deepEqual(BI_HELP_LOCKED_SLUGS, EXPECTED_BI_SLUGS.slice(0, 12));
  assert.equal(bi.articles[0].featured, true);
  assert.equal(bi.articles[0].slug, HELP_ASK_MIKE_FIRST_SLUG);

  for (let i = 0; i < EXPECTED_BI_SLUGS.length; i++) {
    const slug = EXPECTED_BI_SLUGS[i];
    const location = resolveHelpLocation("bi", slug);
    assert.ok(location, slug + " should resolve");
    assert.equal(location.module.id, "bi");
    assert.equal(location.article.slug, slug);
    assert.equal(helpArticleHref("bi", slug), HELP_BASE_PATH + "/bi/" + slug);
    assert.ok(location.article.sections.length >= 6, slug + " needs Ask Mike First-quality sections");
    assert.ok(location.article.title);
    assert.ok(location.article.summary);
  }

  assert.equal(resolveHelpLocation("ask-mike", "morning-brief")?.article.slug, "morning-brief");
  assert.equal(resolveHelpLocation("bi", "mikes-360")?.article.slug, "customer-360");
  assert.equal(helpArticleHref("bi", "mikes-360"), HELP_BASE_PATH + "/bi/customer-360");
  assert.equal(helpArticleHref("bi", "filters-and-tenants"), HELP_BASE_PATH + "/bi/filters-tenants");
  assert.equal(resolveHelpLocation("bi", "not-a-real-article"), null);
  assert.equal(helpArticleHref("crm", "overview"), HELP_BASE_PATH + "/crm/overview");
});

test("Ask Mike BI articles cover live nav surfaces and do not invent modules", function () {
  const catalogText = BI_HELP_ARTICLES.map(function (article) {
    return article.title + " " + article.summary;
  }).join("\n");
  assert.match(catalogText, /Morning Brief/);
  assert.match(catalogText, /Invoice Dash/);
  assert.match(catalogText, /Returns Dash/);
  assert.match(catalogText, /GL Dash/);
  assert.match(catalogText, /AR \/ AP Dash/);
  assert.match(catalogText, /Open Order Dash/);
  assert.match(catalogText, /Inventory Dash/);
  assert.match(catalogText, /Operations Dash/);
  assert.match(catalogText, /Purchasing Dash/);
  assert.match(catalogText, /Executive Scorecards/);
  assert.match(catalogText, /Customer 360/);
  assert.match(catalogText, /Vendor 360/);
  assert.match(catalogText, /Salesman 360/);
  assert.match(catalogText, /Product 360/);
  assert.match(catalogText, /Product Line 360/);
  assert.match(catalogText, /Ask Mike, Predict, and Voice/);
  assert.match(catalogText, /Mike's Builder/);
  assert.match(catalogText, /Workspace/);
  assert.match(catalogText, /Filters and tenants/);

  const morning = resolveHelpLocation("bi", "morning-brief")?.article;
  assert.ok(morning);
  assert.ok(
    morning.sections.some(function (section) {
      return section.id === "custom-brief" || section.id === "briefing-settings";
    })
  );

  const scorecards = resolveHelpLocation("bi", "scorecards")?.article;
  assert.ok(scorecards);
  const scorecardBlob = JSON.stringify(scorecards.sections);
  assert.match(scorecardBlob, /Customer Scorecard/);
  assert.match(scorecardBlob, /Vendor Scorecard/);
  assert.match(scorecardBlob, /Sales Scorecard/);
  assert.match(scorecardBlob, /Salesperson Scorecard/);

  const customer360 = resolveHelpLocation("bi", "customer-360")?.article;
  assert.ok(customer360);
  assert.match(JSON.stringify(customer360.sections), /Customer Scorecard/);
  assert.match(JSON.stringify(resolveHelpLocation("bi", "vendor-360")?.article.sections), /Vendor Scorecard/);
  assert.match(JSON.stringify(resolveHelpLocation("bi", "salesman-360")?.article.sections), /Sales Scorecard/);
  assert.match(JSON.stringify(resolveHelpLocation("bi", "product-360")?.article.sections), /Inventory Dash/);
  assert.match(JSON.stringify(resolveHelpLocation("bi", "product-line-360")?.article.sections), /product-line scorecard/);

  const predictVoice = resolveHelpLocation("bi", "ask-mike-predict-voice")?.article;
  assert.ok(predictVoice);
  assert.ok(
    predictVoice.sections.some(function (section) {
      return section.id === "how-to-predict" || section.id === "how-to-voice";
    })
  );

  const askFirst = resolveHelpLocation("bi", "ask-mike-first")?.article;
  assert.ok(askFirst);
  assert.ok(
    askFirst.sections.some(function (section) {
      return section.id === "ask-vs-predict";
    })
  );

  const crm = helpModuleById("crm");
  const collections = helpModuleById("collections");
  assert.ok(crm && collections);
  assert.equal(crm.articles.length, CRM_HELP_ARTICLE_SLUGS.length);
  assert.equal(crm.articles[0].slug, "overview");
  assert.deepEqual(
    collections.articles.map(function (article) {
      return article.slug;
    }),
    COLLECTIONS_HELP_SLUGS.slice()
  );
});

test("Ask Mike BI Help copy stays end-user and off Hermes / secrets", function () {
  const files = [
    "app/lib/help/bi/index.ts",
    "app/lib/help/bi/morningBrief.ts",
    "app/lib/help/bi/invoiceDash.ts",
    "app/lib/help/bi/returnsDash.ts",
    "app/lib/help/bi/glDash.ts",
    "app/lib/help/bi/arApDash.ts",
    "app/lib/help/bi/openOrderDash.ts",
    "app/lib/help/bi/inventoryDash.ts",
    "app/lib/help/bi/operationsDash.ts",
    "app/lib/help/bi/purchasingDash.ts",
    "app/lib/help/bi/scorecards.ts",
    "app/lib/help/bi/mikes360.ts",
    "app/lib/help/bi/askMikePredictVoice.ts",
    "app/lib/help/bi/mikesBuilder.ts",
    "app/lib/help/bi/workspace.ts",
    "app/lib/help/bi/filtersAndTenants.ts",
  ];
  let blob = "";
  for (let i = 0; i < files.length; i++) {
    blob += read(files[i]);
  }
  assert.doesNotMatch(blob, /Hermes/i);
  assert.doesNotMatch(blob, /GTown/i);
  assert.doesNotMatch(blob, /OPENAI_API_KEY/);
  assert.doesNotMatch(blob, /NTE_/);
  assert.doesNotMatch(blob, /productAccess|canAccessProduct|gatedProductId/);
  assert.match(blob, /Import health/);
  assert.match(blob, /Troubleshooting/);
  assert.match(blob, /Predict/);
});
