import assert from "node:assert/strict";
import { test } from "node:test";
import { displayLabel } from "../displayCell";
import { layoutReport } from "./layout";
import { buildTemplateDoc } from "./templates";
import type { ReportFilters } from "./types";

const FILTERS: ReportFilters = {
  year: "all",
  month: "all",
  salesman: "all",
  branch: "all",
  productLine: "all",
  priceGroup: "all",
};

test("executive one-pager KPI labels keep YTD GP and AR", function () {
  const doc = buildTemplateDoc("executive-one-pager");
  assert.ok(doc);
  const kpis = (((doc && doc.pages[0] && doc.pages[0].blocks[0] && doc.pages[0].blocks[0].bind) || {}).kpis) || [];
  const ytdGp = kpis.find(function (row) {
    return row.path === "ytdGp";
  });
  const ar = kpis.find(function (row) {
    return row.path === "ar";
  });
  assert.equal(ytdGp && ytdGp.label, "YTD GP");
  assert.equal(ar && ar.label, "AR");
  assert.equal(displayLabel(ytdGp && ytdGp.label, ytdGp && ytdGp.path), "YTD GP");
  assert.equal(displayLabel(ar && ar.label, ar && ar.path), "AR");

  const pages = layoutReport(doc, {}, FILTERS);
  const texts: string[] = [];
  for (let p = 0; p < pages.length; p++) {
    const items = pages[p].items;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "text") texts.push(item.text);
    }
  }
  assert.equal(texts.indexOf("YTD GP") >= 0, true);
  assert.equal(texts.indexOf("AR") >= 0, true);
  assert.equal(texts.indexOf("Ytd Gp") >= 0, false);
  assert.equal(texts.indexOf("Ar") >= 0, false);
});

test("print header uses a plain printed date, not ISO", function () {
  const doc = buildTemplateDoc("executive-one-pager");
  assert.ok(doc);
  const pages = layoutReport(doc, {}, FILTERS);
  const texts: string[] = [];
  for (let p = 0; p < pages.length; p++) {
    const items = pages[p].items;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "text") texts.push(item.text);
    }
  }
  const header = texts.find(function (text) {
    return text.indexOf("printed ") >= 0;
  });
  assert.ok(header, "expected a printed-date header line");
  assert.match(String(header), /As of [A-Z][a-z]{2} \d{4} · printed [A-Z][a-z]{2} \d{1,2}, \d{4}/);
  assert.doesNotMatch(String(header), /printed \d{4}-\d{2}-\d{2}/);
});
