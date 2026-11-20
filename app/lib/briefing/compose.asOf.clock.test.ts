/**
 * Issue #612 leftover from #453: composeMorningBrief asOf fallback
 * uses nyCalendarIso() (America/New_York), not UTC toISOString().slice(0, 10).
 *
 * Frozen clocks (EST, UTC-5 after 2026 DST end):
 *   2026-11-20T23:30:00-05:00 = 2026-11-21T04:30:00.000Z  (NY 2026-11-20, UTC 2026-11-21)
 *   2026-11-20T08:30:00-05:00 = 2026-11-20T13:30:00.000Z  (NY 2026-11-20, UTC 2026-11-20)
 */

import assert from "node:assert/strict";
import { before, mock, test } from "node:test";

const EVENING_ISO = "2026-11-20T23:30:00-05:00";
const MORNING_ISO = "2026-11-20T08:30:00-05:00";
const NY_DAY = "2026-11-20";
const UTC_NEXT_DAY = "2026-11-21";
const EXPLICIT_AS_OF = "2026-01-15";

const execBox: { body: unknown; status: number } = {
  body: { windows: {} },
  status: 200,
};

mock.module(new URL("../../api/executive-overview/route.ts", import.meta.url).href, {
  namedExports: {
    GET: async function () {
      return Response.json(execBox.body, { status: execBox.status });
    },
  },
});

let composeMorningBrief: typeof import("./compose").composeMorningBrief;

before(async function () {
  const mod = await import("./compose.ts");
  composeMorningBrief = mod.composeMorningBrief;
});

const RealDate = Date;

function freezeClock(iso: string) {
  const frozenMs = RealDate.parse(iso);
  class FrozenDate extends RealDate {
    constructor(...args: ConstructorParameters<typeof Date>) {
      if (args.length === 0) super(frozenMs);
      else super(...args);
    }
    static now() {
      return frozenMs;
    }
  }
  globalThis.Date = FrozenDate as unknown as DateConstructor;
}

function thawClock() {
  globalThis.Date = RealDate;
}

async function composeWithFrozenClock(iso: string) {
  freezeClock(iso);
  try {
    assert.equal(new Date().toISOString(), new RealDate(iso).toISOString());
    return await composeMorningBrief({
      request: new Request("http://local.test/"),
      selectedScorecardIds: [],
      companyTag: "yb",
    });
  } finally {
    thawClock();
  }
}

test("evening instant: missing windows.asOf uses NY calendar day, not UTC", async function () {
  execBox.body = { windows: {} };
  execBox.status = 200;
  const evening = new RealDate(EVENING_ISO);
  assert.equal(evening.toISOString(), "2026-11-21T04:30:00.000Z");
  assert.equal(evening.toISOString().slice(0, 10), UTC_NEXT_DAY);
  const brief = await composeWithFrozenClock(EVENING_ISO);
  assert.equal(brief.asOf, NY_DAY);
  assert.equal(brief.subject.indexOf("Nov 20, 2026") >= 0, true);
});

test("morning instant: missing windows.asOf stays on the same NY day", async function () {
  execBox.body = { windows: { asOf: "" } };
  execBox.status = 200;
  const morning = new RealDate(MORNING_ISO);
  assert.equal(morning.toISOString(), "2026-11-20T13:30:00.000Z");
  assert.equal(morning.toISOString().slice(0, 10), NY_DAY);
  const brief = await composeWithFrozenClock(MORNING_ISO);
  assert.equal(brief.asOf, NY_DAY);
  assert.equal(brief.subject.indexOf("Nov 20, 2026") >= 0, true);
});

test("explicit windows.asOf is still respected under a frozen evening clock", async function () {
  execBox.body = { windows: { asOf: EXPLICIT_AS_OF }, gradeLetter: "A" };
  execBox.status = 200;
  const brief = await composeWithFrozenClock(EVENING_ISO);
  assert.equal(brief.asOf, EXPLICIT_AS_OF);
  assert.equal(brief.subject.indexOf("Jan 15, 2026") >= 0, true);
  assert.notEqual(brief.asOf, NY_DAY);
  assert.notEqual(brief.asOf, UTC_NEXT_DAY);
});
