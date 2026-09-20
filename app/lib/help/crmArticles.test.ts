import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { CRM_HELP_ARTICLE_SLUGS, CRM_HELP_ARTICLES } from "./crm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("CRM Help articles stay end-user and off Hermes / NTE_ / product-auth", function () {
  const dir = join(root, "app/lib/help/crm");
  const files = readdirSync(dir).filter(function (name) {
    return name.endsWith(".ts") && name !== "index.ts";
  });
  assert.ok(files.length >= 10);
  let blob = "";
  for (let i = 0; i < files.length; i++) {
    blob += read("app/lib/help/crm/" + files[i]);
  }
  blob += read("app/lib/help/crm/index.ts");
  assert.doesNotMatch(blob, /Hermes/i);
  assert.doesNotMatch(blob, /GTown/i);
  assert.doesNotMatch(blob, /NTE_/);
  assert.doesNotMatch(blob, /OPENAI_API_KEY/);
  assert.doesNotMatch(blob, /productAccess|canAccessProduct|gatedProductId/);
  assert.doesNotMatch(blob, /CRM_DATABASE_URL/);
  assert.doesNotMatch(blob, /public\.(crm_|nte_)|\bnte_[a-z0-9_]+\b|\bcrm_[a-z0-9_]+\b|nteCustomerId|inform_customer_id|all_status|cust_num/);
  assert.doesNotMatch(blob, /commission|SPIF|payout/i);
  assert.match(blob, /Ask Mike CRM/);
  assert.match(blob, /When to escalate/);
  assert.match(blob, /Predict/);
});

test("each CRM Help article mirrors Ask Mike First section jobs", function () {
  assert.deepEqual(
    CRM_HELP_ARTICLES.map(function (article) {
      return article.slug;
    }),
    CRM_HELP_ARTICLE_SLUGS.slice()
  );
  for (let i = 0; i < CRM_HELP_ARTICLES.length; i++) {
    const article = CRM_HELP_ARTICLES[i];
    const ids = article.sections.map(function (section) {
      return section.id;
    });
    assert.ok(article.title);
    assert.ok(article.summary);
    assert.ok(ids.indexOf("what-it-is") >= 0 || ids.indexOf("what-this-product-is") >= 0 || article.slug === "overview");
    assert.ok(
      article.sections.some(function (section) {
        return section.id === "when-to-escalate";
      }),
      article.slug + " needs when-to-escalate"
    );
    assert.ok(
      article.sections.some(function (section) {
        return section.id === "troubleshooting" || section.id === "tips" || section.id === "when-to-use";
      }),
      article.slug + " needs how-to / tips"
    );
    assert.equal(new Set(ids).size, ids.length, article.slug + " has duplicate section ids");
  }
  const predict = CRM_HELP_ARTICLES.filter(function (article) {
    return article.slug === "ask-mike-predict";
  })[0];
  assert.ok(predict);
  assert.ok(
    predict.sections.some(function (section) {
      return section.id === "ask-vs-predict";
    })
  );
  assert.ok(
    predict.sections.some(function (section) {
      return section.blocks.some(function (block) {
        return block.type === "examples" && block.items.length >= 5;
      });
    })
  );
});
