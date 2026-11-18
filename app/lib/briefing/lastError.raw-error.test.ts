import assert from "node:assert/strict";
import { test } from "node:test";
import { briefingLastErrorFromRow, BRIEFING_LAST_ERROR_PUBLIC } from "./settings";
import { ASK_SCHEDULE_LAST_ERROR_PUBLIC, askScheduleLastErrorFromRow } from "../askSchedules/store";
import { REPORT_SCHEDULE_LAST_ERROR_PUBLIC, reportScheduleLastErrorFromRow } from "../reports/schedule";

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
