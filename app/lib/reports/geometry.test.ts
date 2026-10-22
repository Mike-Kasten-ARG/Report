import test from "node:test";
import assert from "node:assert/strict";
import { previewReportScale, ptToCss } from "./geometry";

test("preview zoom starts at fit width and can go closer", function () {
  const pageWidth = ptToCss(612);
  const fitted = previewReportScale(480, pageWidth, 1);
  assert.ok(fitted < 1);
  assert.ok(fitted * pageWidth <= 480.01);
  const closer = previewReportScale(480, pageWidth, 1.5);
  assert.ok(closer > fitted);
  assert.ok(closer * pageWidth > 480);
});
