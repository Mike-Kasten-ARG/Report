import test from "node:test";
import assert from "node:assert/strict";
import {
  EXCEPTION_STATUSES,
  EXCEPTION_TYPES,
  exceptionExcludesFromAging,
  exceptionExcludesFromChase,
  exceptionStatusLabel,
  exceptionTypeLabel,
  isActiveExceptionStatus,
  parseExceptionStatus,
  parseExceptionStatusFilter,
  parseExceptionType,
  requireExceptionType,
} from "./exceptionModel";

test("exception types cover the collector dispute set", function () {
  assert.deepEqual([...EXCEPTION_TYPES], [
    "invoice_dispute",
    "short_pay",
    "unapplied_cash",
    "missing_pod",
    "pricing",
    "tax",
    "account_hold",
  ]);
  assert.deepEqual([...EXCEPTION_STATUSES], ["open", "in_review", "resolved", "cancelled"]);
});

test("parseExceptionType accepts collector aliases", function () {
  assert.equal(parseExceptionType("dispute"), "invoice_dispute");
  assert.equal(parseExceptionType("Invoice dispute"), "invoice_dispute");
  assert.equal(parseExceptionType("short-pay"), "short_pay");
  assert.equal(parseExceptionType("unapplied cash"), "unapplied_cash");
  assert.equal(parseExceptionType("POD"), "missing_pod");
  assert.equal(parseExceptionType("proof of delivery"), "missing_pod");
  assert.equal(parseExceptionType("pricing problem"), "pricing");
  assert.equal(parseExceptionType("tax issue"), "tax");
  assert.equal(parseExceptionType("credit hold"), "account_hold");
  assert.equal(parseExceptionType("nope"), null);
  assert.throws(function () {
    requireExceptionType("");
  }, /exceptionType is required/);
});

test("status aliases match Collections open / resolve / cancel language", function () {
  assert.equal(parseExceptionStatus("pending"), "open");
  assert.equal(parseExceptionStatus("in-review"), "in_review");
  assert.equal(parseExceptionStatus("review"), "in_review");
  assert.equal(parseExceptionStatus("clear"), "resolved");
  assert.equal(parseExceptionStatus("closed"), "resolved");
  assert.equal(parseExceptionStatus("canceled"), "cancelled");
  assert.equal(parseExceptionStatusFilter("active"), "active");
  assert.equal(parseExceptionStatusFilter("all"), null);
  assert.equal(isActiveExceptionStatus("open"), true);
  assert.equal(isActiveExceptionStatus("in_review"), true);
  assert.equal(isActiveExceptionStatus("resolved"), false);
  assert.equal(isActiveExceptionStatus("cancelled"), false);
  assert.equal(exceptionExcludesFromAging("open"), true);
  assert.equal(exceptionExcludesFromChase("in_review"), true);
  assert.equal(exceptionExcludesFromAging("resolved"), false);
});

test("labels stay collector language", function () {
  assert.equal(exceptionTypeLabel("missing_pod"), "Missing POD");
  assert.equal(exceptionTypeLabel("invoice_dispute"), "Invoice dispute");
  assert.equal(exceptionStatusLabel("in_review"), "In review");
  assert.equal(exceptionStatusLabel("open"), "Open");
  assert.equal(exceptionStatusLabel("resolved"), "Resolved");
});
