import assert from "node:assert/strict";
import { test } from "node:test";
import { ACRONYM_LOOKUP, isAcronym, KNOWN_ACRONYMS } from "./acronyms";

const REQUIRED = ["YTD", "LYTD", "MTD", "LMTD", "GP", "AR", "AP", "SKU", "UOM", "PO"];

test("known acronym list includes the required business tokens", function () {
  const set = new Set(KNOWN_ACRONYMS);
  for (let i = 0; i < REQUIRED.length; i++) {
    assert.equal(set.has(REQUIRED[i] as (typeof KNOWN_ACRONYMS)[number]), true, REQUIRED[i]);
  }
  assert.equal(KNOWN_ACRONYMS.length >= REQUIRED.length, true);
});

test("isAcronym is case-insensitive and ignores punctuation", function () {
  assert.equal(isAcronym("YTD"), true);
  assert.equal(isAcronym("ytd"), true);
  assert.equal(isAcronym("Gp"), true);
  assert.equal(isAcronym("GP%"), true);
  assert.equal(isAcronym("AR"), true);
  assert.equal(isAcronym("sku"), true);
  assert.equal(isAcronym("uom"), true);
  assert.equal(isAcronym("PO"), true);
  assert.equal(isAcronym("LYTD"), true);
  assert.equal(isAcronym("LMTD"), true);
  assert.equal(isAcronym("Warehouse"), false);
  assert.equal(isAcronym("WHSE"), false);
  assert.equal(isAcronym(""), false);
  assert.equal(!!ACRONYM_LOOKUP.ytd, true);
  assert.equal(!!ACRONYM_LOOKUP.gp, true);
});
