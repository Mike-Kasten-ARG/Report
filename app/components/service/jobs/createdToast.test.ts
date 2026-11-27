import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createdJobHref, createdToastDecision, createdToastText } from "./createdToast";

const here = dirname(fileURLToPath(import.meta.url));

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
  assert.equal(createdToastText("1", { number: 1001 }), "Job #1001 created.");
});

test("createdJobHref appends created=1", function () {
  assert.equal(createdJobHref("/service/jobs/abc"), "/service/jobs/abc?created=1");
  assert.equal(createdJobHref("/service/jobs/abc?tab=overview"), "/service/jobs/abc?tab=overview&created=1");
});

test("createdToastDecision: created=1 on a loaded job toasts and strips", function () {
  assert.deepEqual(
    createdToastDecision({ created: "1", loading: false, notFound: false, job: { number: 1001 } }),
    { toast: "Job #1001 created.", stripCreatedParam: true, waitForLoad: false }
  );
});

test("createdToastDecision: other created values strip with no toast", function () {
  assert.deepEqual(
    createdToastDecision({ created: "yes", loading: false, notFound: false, job: { number: 1001 } }),
    { toast: null, stripCreatedParam: true, waitForLoad: false }
  );
  assert.deepEqual(
    createdToastDecision({ created: "Job #1001 created.", loading: true, notFound: false, job: { number: 1001 } }),
    { toast: null, stripCreatedParam: true, waitForLoad: false }
  );
});

test("createdToastDecision: missing job never toasts", function () {
  assert.deepEqual(
    createdToastDecision({ created: "1", loading: false, notFound: true, job: { number: 1001 } }),
    { toast: null, stripCreatedParam: true, waitForLoad: false }
  );
  assert.deepEqual(
    createdToastDecision({ created: "1", loading: false, notFound: false, job: null }),
    { toast: null, stripCreatedParam: true, waitForLoad: false }
  );
});

test("createdToastDecision: waits for load before toasting created=1", function () {
  assert.deepEqual(
    createdToastDecision({ created: "1", loading: true, notFound: false, job: null }),
    { toast: null, stripCreatedParam: false, waitForLoad: true }
  );
});

test("JobDetailClient and JobsListClient wire the created toast helpers", function () {
  const detail = readFileSync(join(here, "JobDetailClient.tsx"), "utf8");
  const list = readFileSync(join(here, "JobsListClient.tsx"), "utf8");
  const helpers = readFileSync(join(here, "createdToast.ts"), "utf8");
  assert.match(detail, /createdToastDecision/);
  assert.match(detail, /setToast\(decision\.toast\)/);
  assert.equal(detail.indexOf("setToast(created"), -1);
  assert.match(detail, /router\.replace\(serviceJobHref\(jobId,/);
  assert.match(list, /router\.push\(createdJobHref\(href\)\)/);
  assert.equal(list.indexOf('"created=" +'), -1);
  assert.equal(list.indexOf("'created=' +"), -1);
  assert.doesNotMatch(list, /created=\$\{/);
  assert.match(helpers, /created=1/);
});
