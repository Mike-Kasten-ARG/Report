import assert from "node:assert/strict";
import { test } from "node:test";
import { ServiceClientError } from "../db";
import { likeEscape, parseHours, parseMoney, parseYearOrNull } from "./parse";

test("parseMoney accepts currency formatting and rejects junk", function () {
  assert.equal(parseMoney("$1,095.00"), 1095);
  assert.equal(parseMoney(" 1 095.50 "), 1095.5);
  assert.equal(parseMoney(14), 14);
  assert.equal(parseMoney(""), 0);
  assert.equal(parseMoney(1.005), 1.01);
  assert.equal(parseMoney("1.005"), 1.01);
  assert.throws(function () { parseMoney("abc"); }, ServiceClientError);
  assert.throws(function () { parseMoney("-1"); }, ServiceClientError);
  assert.throws(function () { parseMoney("999999999999"); }, ServiceClientError);
});

test("parseHours and parseYearOrNull reject out of range", function () {
  assert.equal(parseHours("1.5"), 1.5);
  assert.throws(function () { parseHours(-1); }, ServiceClientError);
  assert.equal(parseYearOrNull("2014"), 2014);
  assert.throws(function () { parseYearOrNull("99999"); }, ServiceClientError);
  assert.throws(function () { parseYearOrNull("abc"); }, ServiceClientError);
});

test("likeEscape treats % and _ as literals", function () {
  assert.equal(likeEscape("100%_off"), "100\\%\\_off");
});
