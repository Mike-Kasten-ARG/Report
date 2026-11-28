import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const here = dirname(fileURLToPath(import.meta.url));

function src(rel: string): string {
  return readFileSync(join(here, rel), "utf8");
}

function assertLoadedBefore(file: string, loadedNeedle: string, actionCopy: string, emptyCopy: string) {
  const text = src(file);
  const loadedAt = text.indexOf("if (!loaded)");
  const skeletonAt = text.indexOf(loadedNeedle);
  const actionAt = text.indexOf(actionCopy);
  const emptyAt = text.indexOf(emptyCopy);
  assert.ok(loadedAt >= 0, file + " loaded flag");
  assert.ok(skeletonAt > loadedAt, file + " skeleton after loaded check");
  assert.ok(actionAt > skeletonAt, file + " action copy after skeleton");
  assert.ok(emptyAt > loadedAt, file + " empty copy after loaded check");
  assert.match(text, /setLoaded\(true\)/);
  assert.match(text, /JobTabSkeleton/);
}

test("JobEstimatesTab hides empty state and New estimate until loaded", function () {
  assertLoadedBefore(
    "estimates/JobEstimatesTab.tsx",
    "Loading estimates",
    "New estimate",
    "No estimates on this job yet."
  );
});

test("JobInvoiceTab hides Create invoice until loaded", function () {
  assertLoadedBefore(
    "invoices/JobInvoiceTab.tsx",
    "Loading invoice",
    "Create invoice",
    "No sold estimate on this job yet."
  );
});

test("JobTabSkeleton is a busy status, not an action", function () {
  const text = src("JobTabSkeleton.tsx");
  assert.match(text, /role="status"/);
  assert.match(text, /aria-busy="true"/);
  assert.doesNotMatch(text, /New estimate/);
  assert.doesNotMatch(text, /Create invoice/);
});

test("N8: failed job-tab fetch shows error + Retry, not empty+New", function () {
  const estimates = src("estimates/JobEstimatesTab.tsx");
  const invoice = src("invoices/JobInvoiceTab.tsx");
  assert.match(estimates, /Retry/);
  assert.match(invoice, /Retry/);
  const estError = estimates.indexOf("if (error)");
  const estEmpty = estimates.indexOf("No estimates on this job yet.");
  const invError = invoice.indexOf("if (error)");
  const invEmpty = invoice.indexOf("No sold estimate on this job yet.");
  assert.ok(estError >= 0 && estEmpty > estError);
  assert.ok(invError >= 0 && invEmpty > invError);
  assert.match(estimates, /if \(!detail\.ok\)/);
  assert.match(invoice, /if \(!detail\.ok\)/);
});

test("Revise refetches the tab only — mutate(..., false) skips onChanged", function () {
  const text = src("estimates/JobEstimatesTab.tsx");
  assert.match(text, /notifyParent = true/);
  assert.match(text, /if \(notifyParent && onChanged\) onChanged\(\)/);
  assert.match(
    text,
    /onRevise=\{function \(\) \{\s*mutate\("\/api\/service\/estimates\/" \+ estimate\.id \+ "\/revise", "POST", undefined, false\);/
  );
  assert.match(text, /onDuplicate=\{function \(optionId\) \{\s*mutate\(/);
});
