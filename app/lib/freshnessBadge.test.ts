import test from "node:test";
import assert from "node:assert/strict";
import { badgeFromFreshness, freshnessBadgeText } from "./freshnessBadge";

test("stale badge copy stays user-facing and off Hermes/NTE", function () {
  const badge = badgeFromFreshness({
    stale: true,
    overall: { relative: "2 days ago", nyLabel: "Fri, Sep 17" },
  });
  assert.equal(badge.stale, true);
  assert.equal(freshnessBadgeText(badge), "Stale · 2 days ago");
  assert.equal(freshnessBadgeText(badge).toLowerCase().indexOf("nte") < 0, true);
  assert.equal(freshnessBadgeText(badge).toLowerCase().indexOf("hermes") < 0, true);
  assert.equal(freshnessBadgeText(badgeFromFreshness({ stale: false })), "");
});
