import test from "node:test";
import assert from "node:assert/strict";
import { emptyDoc, isDraftDoc, listBlockTypes, normalizeDoc } from "./normalize";

test("normalizeDoc keeps archive + templateId on the JSON doc (no SQL ALTER)", function () {
  const doc = normalizeDoc({
    pages: [{ blocks: [{ type: "text", bind: { text: "Hi" } }] }],
    archived: true,
    templateId: "executive-one-pager",
    extraSql: "nope",
  });
  assert.equal(doc.archived, true);
  assert.equal(doc.templateId, "executive-one-pager");
  assert.equal(isDraftDoc(doc), false);
});

test("empty docs are drafts; live blocks are not", function () {
  assert.equal(isDraftDoc(emptyDoc()), true);
  assert.equal(isDraftDoc(normalizeDoc({ pages: [{ blocks: [{ type: "spacer" }] }] })), true);
  const live = normalizeDoc({
    pages: [{ blocks: [{ type: "kpi", bind: { kpis: [{ label: "YTD", path: "ytd", format: "money" }] } }] }],
  });
  assert.equal(isDraftDoc(live), false);
  assert.deepEqual(listBlockTypes(live), ["kpi"]);
});
