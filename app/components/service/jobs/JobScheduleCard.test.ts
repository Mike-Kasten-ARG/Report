import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import React from "react";
import { zonedHourToInstant } from "../../../lib/service/dispatch";
import type { JobDetailDto } from "../../../lib/service/jobsModel";
import JobScheduleCard, { JobDurationSelect, resolvePatchError } from "./JobScheduleCard";

(globalThis as { React?: typeof React }).React = React;

const here = dirname(fileURLToPath(import.meta.url));

function detail(over: Partial<JobDetailDto["job"]> = {}): JobDetailDto {
  return {
    job: {
      id: "11111111-1111-4111-8111-111111111111",
      number: 1001,
      customerId: "22222222-2222-4222-8222-222222222222",
      locationId: "33333333-3333-4333-8333-333333333333",
      jobType: "Repair",
      priority: "Normal",
      summary: "Leak",
      status: "scheduled",
      technicianId: null,
      scheduledStart: zonedHourToInstant("2026-11-27", 20, "America/New_York").toISOString(),
      durationHours: 24,
      arrivalWindowMinutes: null,
      completedAt: null,
      canceledReason: null,
      createdAt: "2026-11-27T12:00:00.000Z",
      updatedAt: "2026-11-27T12:00:00.000Z",
      ...over,
    },
    customer: { id: "22222222-2222-4222-8222-222222222222", name: "Pat", phone: null, email: null },
    location: {
      id: "33333333-3333-4333-8333-333333333333",
      label: "Home",
      address: "1 Main",
      city: "Town",
      state: "NY",
      zip: "10001",
      accessNotes: null,
    },
    technician: null,
    member: true,
    money: { estimates: [], soldTotal: null, invoice: null },
  };
}

test("JobScheduleCard shows a 24h duration option and overnight arrival text", function () {
  const html = renderToStaticMarkup(
    createElement(JobScheduleCard, {
      detail: detail(),
      technicians: [],
      timezone: "America/New_York",
      onAssign: function () {},
      onPatch: function () {},
    })
  );
  assert.match(html, /<option[^>]*value="24"[^>]*>24 h<\/option>/);
  assert.match(html, /selected[^>]*value="24"|value="24"[^>]*selected/);
  assert.match(html, /8:00 PM to 8:00 PM \+1 day/);
  assert.doesNotMatch(html, /8:00 PM to 8:00 PM<\/dd>/);
});

test("JobDurationSelect renders a field-level error and clears it", function () {
  const withError = renderToStaticMarkup(
    createElement(JobDurationSelect, {
      value: 2,
      error: "Duration is invalid.",
      onChange: function () {},
    })
  );
  assert.match(withError, /role="alert"/);
  assert.match(withError, /Duration is invalid\./);
  assert.match(withError, /aria-describedby=/);
  assert.match(withError, /aria-invalid="true"/);

  const cleared = renderToStaticMarkup(
    createElement(JobDurationSelect, {
      value: 2,
      error: null,
      onChange: function () {},
    })
  );
  assert.doesNotMatch(cleared, /role="alert"/);
  assert.doesNotMatch(cleared, /Duration is invalid/);
  assert.doesNotMatch(cleared, /aria-describedby=/);
});

test("resolvePatchError keeps the server message and clears on success", async function () {
  assert.equal(await resolvePatchError(null), null);
  assert.equal(await resolvePatchError(Promise.resolve(null)), null);
  assert.equal(await resolvePatchError("Duration is invalid."), "Duration is invalid.");
  assert.equal(await resolvePatchError(Promise.resolve("Duration is invalid.")), "Duration is invalid.");
  assert.equal(await resolvePatchError(Promise.reject(new Error("Duration is invalid."))), "Duration is invalid.");
  const src = readFileSync(join(here, "JobScheduleCard.tsx"), "utf8");
  assert.match(src, /durationSelectHours\(value\)/);
  assert.match(src, /resolvePatchError\(pending\)\.then/);
  assert.match(src, /setDurationError\(message\)/);
  assert.match(src, /role="alert"/);
});
