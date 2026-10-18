import assert from "node:assert/strict";
import { test } from "node:test";
import { demoCustomerAlias } from "./aliases";
import {
  DEMO_UNKNOWN_CUSTOMER,
  overlayCustomerFilterAlias,
  rememberCustomerCandidates,
  resetCustomerFilterAliasForTests,
  resolveCustomerFilterPair,
} from "./customerFilterAlias";

test("customer filter values are unique and real names are unknown", function () {
  resetCustomerFilterAliasForTests();
  const pairs = [
    { custNum: "0000101", name: "A A REALE" },
    { custNum: "0000102", name: "CONTACT PLUS" },
    { custNum: "0000189", name: "PINNACLEELECTRIC" },
  ];
  rememberCustomerCandidates(null, pairs);
  const aliases = pairs.map(function (p) {
    return overlayCustomerFilterAlias(p.custNum);
  });
  assert.equal(new Set(aliases).size, aliases.length);
  for (let i = 0; i < pairs.length; i++) {
    const resolved = resolveCustomerFilterPair(aliases[i], pairs);
    assert.equal(resolved.name, pairs[i].name);
    assert.equal(resolved.custNum, pairs[i].custNum);
    assert.equal(resolveCustomerFilterPair(pairs[i].name, pairs).name, DEMO_UNKNOWN_CUSTOMER);
    const pretty = demoCustomerAlias(pairs[i].custNum);
    const prettyHits = pairs.filter(function (p) {
      return demoCustomerAlias(p.custNum) === pretty;
    });
    if (prettyHits.length === 1) {
      assert.equal(resolveCustomerFilterPair(pretty, pairs).name, prettyHits[0].name);
    }
  }
  assert.equal(resolveCustomerFilterPair("0000189", pairs).custNum, "0000189");
  resetCustomerFilterAliasForTests();
});

test("many names for one cust_num share one alias and decode to that number", function () {
  resetCustomerFilterAliasForTests();
  const pairs = [
    { custNum: "0000101", name: "A A REALE" },
    { custNum: "0000101", name: "A A REALE INC" },
    { custNum: "0000101", name: "AA REALE" },
    { custNum: "0000102", name: "CONTACT PLUS" },
  ];
  rememberCustomerCandidates(null, pairs);
  const aliases = pairs.map(function (p) {
    return overlayCustomerFilterAlias(p.name);
  });
  assert.equal(aliases[0], aliases[1]);
  assert.equal(aliases[0], aliases[2]);
  assert.notEqual(aliases[0], aliases[3]);
  const decoded = resolveCustomerFilterPair(aliases[0], pairs);
  assert.equal(decoded.custNum, "0000101");
  resetCustomerFilterAliasForTests();
});
