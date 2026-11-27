import assert from "node:assert/strict";
import { test } from "node:test";
import { createdToastText } from "./createdToast";

test("createdToastText ignores arbitrary created query values", function () {
  assert.equal(createdToastText("Job #1001 created. Assign it on the dispatch board."), null);
  assert.equal(createdToastText("<script>alert(1)</script>", { number: 1001 }), null);
  assert.equal(createdToastText("1; stolen-copy", { number: 9 }), null);
  assert.equal(createdToastText(""), null);
  assert.equal(createdToastText(undefined), null);
  assert.equal(createdToastText(null, { number: 1001 }), null);
});

test("createdToastText only toasts the fixed copy for created=1", function () {
  assert.equal(createdToastText("1"), "Job created.");
  assert.equal(createdToastText("1", null), "Job created.");
  assert.equal(createdToastText("1", { number: 1001 }), "Job #1001 created");
});
