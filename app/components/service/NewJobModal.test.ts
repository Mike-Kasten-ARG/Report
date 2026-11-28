import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import React from "react";
import { createJobErrorMessage, JobsRequestError } from "../../lib/service/jobsClient";
import { PUBLIC_UI_ERROR_HEADING, PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";
import NewJobModal, { NewJobServerError } from "./NewJobModal";

(globalThis as { React?: typeof React }).React = React;

const here = dirname(fileURLToPath(import.meta.url));

test("createJobErrorMessage prefers JobsRequestError.message", function () {
  assert.equal(
    createJobErrorMessage(new JobsRequestError("This job would run past the end of the day (7 PM). Pick a start at or before 5 PM.", 400)),
    "This job would run past the end of the day (7 PM). Pick a start at or before 5 PM."
  );
  assert.equal(createJobErrorMessage(new JobsRequestError("Duration is invalid.", 400)), "Duration is invalid.");
  assert.equal(createJobErrorMessage(new Error("network down")), "network down");
  assert.equal(createJobErrorMessage({}), "Couldn't create the job.");
  assert.equal(createJobErrorMessage(null), "Couldn't create the job.");
});

test("NewJobServerError renders the server message inline", function () {
  const html = renderToStaticMarkup(
    createElement(NewJobServerError, {
      message: "This job would run past the end of the day (7 PM). Pick a start at or before 5 PM.",
    })
  );
  assert.match(html, /role="alert"/);
  assert.match(html, /This job would run past the end of the day \(7 PM\)/);
  assert.doesNotMatch(html, new RegExp(PUBLIC_UI_ERROR_HEADING.replace(/'/g, "(?:'|&#39;|&apos;|&#x27;)")));
  assert.doesNotMatch(html, /Something went wrong\. Please try again/);
  const empty = renderToStaticMarkup(createElement(NewJobServerError, { message: null }));
  assert.equal(empty, "");
});

test("NewJobModal wires the server create error into NewJobServerError", function () {
  const src = readFileSync(join(here, "NewJobModal.tsx"), "utf8");
  assert.match(src, /createJobErrorMessage\(err\)/);
  assert.match(src, /<NewJobServerError message=\{errors\.form\} \/>/);
  assert.doesNotMatch(src, /errors\.form \? <UiError/);
  assert.match(src, /<UiError error=\{loadError\} status=\{loadStatus\} \/>/);
  const html = renderToStaticMarkup(createElement(NewJobModal, { open: true, onClose: function () {} }));
  assert.match(html, /New job/);
  assert.doesNotMatch(html, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
});
