import test from "node:test";
import assert from "node:assert/strict";
import {
  LETTER_BRAND,
  LETTER_SENDER_FALLBACK,
  formatDaysPastDue,
  formatLetterDate,
  formatLetterMoney,
  letterSenderName,
  letterSourceLabel,
} from "./letterFormat";

test("letter sender falls back tenant then MCubed Collections", function () {
  assert.equal(letterSenderName("Y&B", "Demo Co"), "Y&B");
  assert.equal(letterSenderName("", "Demo Co"), "Demo Co");
  assert.equal(letterSenderName(null, null), LETTER_SENDER_FALLBACK);
  assert.equal(LETTER_SENDER_FALLBACK, "MCubed Collections");
  assert.equal(LETTER_BRAND, "Ask Mike Collections");
});

test("letter dates and money are print-pack formatted", function () {
  assert.equal(formatLetterDate("2026-09-16"), "September 16, 2026");
  assert.equal(formatLetterDate("2026-08-01"), "August 1, 2026");
  assert.equal(formatLetterDate(""), "-");
  assert.equal(formatLetterDate(null), "-");
  assert.equal(formatLetterMoney(1250.5), "$1,250.50");
  assert.equal(formatLetterMoney(-40), "-$40.00");
  assert.equal(formatDaysPastDue(0), "Current");
  assert.equal(formatDaysPastDue(1), "1 day");
  assert.equal(formatDaysPastDue(15), "15 days");
  assert.equal(letterSourceLabel("master"), "Letter Type Master");
  assert.equal(letterSourceLabel("missing-master"), "master text missing");
});
