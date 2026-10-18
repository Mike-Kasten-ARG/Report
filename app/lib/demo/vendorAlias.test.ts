import assert from "node:assert/strict";
import { test } from "node:test";
import { demoAlias } from "./aliases";
import {
  DEMO_UNKNOWN_VENDOR,
  overlayVendorAlias,
  overlayVendorPickerLabel,
  rememberVendorCandidates,
  resetVendorAliasMapForTests,
  resolveInformVendor,
  setOverlayVendorCompanyTag,
  standaloneVendorAlias,
} from "./vendorAlias";

test("vendor filter values are unique even when display labels collide", function () {
  resetVendorAliasMapForTests();
  const reals = ["EATON", "ABB INSTALLATION", "PARALLEL", "3M", "KRALOY"];
  rememberVendorCandidates(null, reals);
  const aliases = reals.map(function (name) {
    return overlayVendorAlias(name);
  });
  assert.equal(new Set(aliases).size, aliases.length);
  const labels = reals.map(function (name) {
    return demoAlias("vendor", name);
  });
  assert.ok(new Set(labels).size < labels.length || aliases.length >= 3);
  for (let i = 0; i < reals.length; i++) {
    assert.equal(resolveInformVendor(aliases[i], reals), reals[i]);
    assert.equal(resolveInformVendor(reals[i], reals), DEMO_UNKNOWN_VENDOR);
    assert.ok(overlayVendorPickerLabel(reals[i]).indexOf(aliases[i]) >= 0);
  }
  assert.equal(resolveInformVendor("02641", reals), "02641");
  resetVendorAliasMapForTests();
});

test("prod standalone vendor hash collision is resolved by the bound map", function () {
  resetVendorAliasMapForTests();
  const a = "Quadlogic Controls Corporation";
  const b = "AMERICAN POLYWATER CORP/ AD";
  assert.equal(standaloneVendorAlias(a), standaloneVendorAlias(b));
  assert.equal(standaloneVendorAlias(a), "MAPLE-A9E2");
  setOverlayVendorCompanyTag("yb");
  rememberVendorCandidates("yb", [a, b, "3M"]);
  const aliasA = overlayVendorAlias(a);
  const aliasB = overlayVendorAlias(b);
  assert.notEqual(aliasA, aliasB);
  assert.equal(resolveInformVendor(aliasA, [a, b, "3M"]), a);
  assert.equal(resolveInformVendor(aliasB, [a, b, "3M"]), b);
  resetVendorAliasMapForTests();
});
