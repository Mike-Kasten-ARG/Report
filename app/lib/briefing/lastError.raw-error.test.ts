import assert from "node:assert/strict";
import { test } from "node:test";
import { briefingLastErrorFromRow, BRIEFING_LAST_ERROR_PUBLIC, rowToSettings } from "./settings";
import {
  ASK_SCHEDULE_LAST_ERROR_PUBLIC,
  askScheduleLastErrorFromRow,
  rowToSchedule as askRowToSchedule,
} from "../askSchedules/store";
import {
  REPORT_SCHEDULE_LAST_ERROR_PUBLIC,
  reportScheduleLastErrorFromRow,
  rowToSchedule as reportRowToSchedule,
} from "../reports/schedule";

const RAW =
  'Resend error: invalid API key postgres://user:secret@db-host/app relation "zz_sentinel_c" does not exist SELECT customerId amount required';

test("briefing/ask/reports lastError is curated on read, even when the row holds raw provider text", function () {
  const briefing = briefingLastErrorFromRow({ last_error: RAW });
  assert.equal(briefing, BRIEFING_LAST_ERROR_PUBLIC);
  assert.equal(String(briefing).indexOf("Resend") < 0, true);
  assert.equal(String(briefing).indexOf("zz_sentinel_c") < 0, true);
  assert.equal(String(briefing).indexOf("secret") < 0, true);
  assert.equal(briefingLastErrorFromRow({ last_error: null }), null);
  assert.equal(briefingLastErrorFromRow({ last_error: "" }), null);

  const ask = askScheduleLastErrorFromRow({ last_error: RAW });
  assert.equal(ask, ASK_SCHEDULE_LAST_ERROR_PUBLIC);
  assert.equal(String(ask).indexOf("Resend") < 0, true);
  assert.equal(String(ask).indexOf("zz_sentinel_c") < 0, true);

  const report = reportScheduleLastErrorFromRow({ last_error: RAW });
  assert.equal(report, REPORT_SCHEDULE_LAST_ERROR_PUBLIC);
  assert.equal(String(report).indexOf("Resend") < 0, true);
  assert.equal(String(report).indexOf("postgres://") < 0, true);
});

test("briefing/ask/reports row mappers curate lastError from a raw last_error column", function () {
  const briefing = rowToSettings({
    recipients: [],
    days_of_week: [1, 2, 3, 4, 5],
    send_time: "07:00",
    tz_name: "America/New_York",
    enabled: false,
    last_error: RAW,
  });
  assert.equal(briefing.lastError, BRIEFING_LAST_ERROR_PUBLIC);
  assert.equal(String(briefing.lastError).indexOf("zz_sentinel_c") < 0, true);
  assert.equal(String(briefing.lastError).indexOf("Resend") < 0, true);

  const ask = askRowToSchedule({
    id: "11111111-1111-4111-8111-111111111111",
    tenant_id: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    user_id: "u1",
    saved_prompt_id: "22222222-2222-4222-8222-222222222222",
    prompt_name: "Daily",
    prompt: "hi",
    mode: "normal",
    cadence: "weekdays",
    send_time: "07:00",
    tz_name: "America/New_York",
    enabled: true,
    owner_email: "pat@example.com",
    extra_recipients: [],
    last_error: RAW,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  });
  assert.equal(ask.lastError, ASK_SCHEDULE_LAST_ERROR_PUBLIC);
  assert.equal(String(ask.lastError).indexOf("zz_sentinel_c") < 0, true);
  assert.equal(String(ask.lastError).indexOf("secret") < 0, true);

  const report = reportRowToSchedule({
    recipients: ["pat@example.com"],
    days_of_week: [1],
    send_time: "07:00",
    tz_name: "America/New_York",
    enabled: true,
    attach_pdf: true,
    attach_csv: false,
    last_error: RAW,
  });
  assert.equal(report.lastError, REPORT_SCHEDULE_LAST_ERROR_PUBLIC);
  assert.equal(String(report.lastError).indexOf("postgres://") < 0, true);
  assert.equal(String(report.lastError).indexOf("amount required") < 0, true);
});

test("row mappers keep empty last_error null and never fall through to a raw column", function () {
  const briefingEmpty = rowToSettings({
    recipients: [],
    days_of_week: [1, 2, 3, 4, 5],
    send_time: "07:00",
    tz_name: "America/New_York",
    enabled: false,
    last_error: "",
    last_sent_at: RAW,
  });
  assert.equal(briefingEmpty.lastError, null);
  assert.equal(briefingLastErrorFromRow({ last_error: "" }), null);

  const askEmpty = askRowToSchedule({
    id: "11111111-1111-4111-8111-111111111111",
    tenant_id: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    user_id: "u1",
    saved_prompt_id: "22222222-2222-4222-8222-222222222222",
    prompt_name: "Daily",
    prompt: "hi",
    mode: "normal",
    cadence: "weekdays",
    send_time: "07:00",
    tz_name: "America/New_York",
    enabled: true,
    owner_email: "pat@example.com",
    extra_recipients: [],
    last_error: "",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  });
  assert.equal(askEmpty.lastError, null);

  const reportEmpty = reportRowToSchedule({
    recipients: ["pat@example.com"],
    days_of_week: [1],
    send_time: "07:00",
    tz_name: "America/New_York",
    enabled: true,
    attach_pdf: true,
    attach_csv: false,
    last_error: "",
  });
  assert.equal(reportEmpty.lastError, null);
  assert.notEqual(briefingEmpty.lastError, RAW);
  assert.notEqual(askEmpty.lastError, RAW);
});
