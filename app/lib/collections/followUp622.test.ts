/**
 * Issue #622: #617 follow-ups — 390 product name, Letters 503 copy,
 * connection/syntax wording, message-only 42P01/42501.
 */

import assert from "node:assert/strict";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

(globalThis as { React?: typeof React }).React = React;
import { UiError } from "../../components/UiStates";
import { COLLECTIONS_GENERIC_SETUP } from "./httpError";
import { PUBLIC_UI_ERROR_HEADING, PUBLIC_UI_ERROR_MESSAGE } from "../http/publicErrorMessage";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("#622 Letters history passes 503 status into UiError", function () {
  const history = read("app/components/collections/LetterSendHistory.tsx");
  assert.match(history, /setStatus\(next\.status\)/);
  assert.match(history, /<UiError error=\{error\} status=\{status\} \/>/);
  assert.doesNotMatch(history, /<UiError error=\{error\} \/>/);
});

test("#622 UiError keeps curated 503 setup copy and hides 500 SQL", function () {
  const setup = renderToStaticMarkup(
    createElement(UiError, { error: COLLECTIONS_GENERIC_SETUP, status: 503 })
  );
  assert.match(setup, /Couldn(?:'|&#39;|&apos;|&#x27;)t load/);
  assert.match(setup, /Collections setup\/permissions are incomplete/);
  assert.doesNotMatch(setup, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(setup, /API Error/);

  const generic = renderToStaticMarkup(
    createElement(UiError, { error: 'relation "collection_letter_sends" does not exist', status: 500 })
  );
  assert.match(generic, new RegExp(PUBLIC_UI_ERROR_HEADING.replace(/'/g, "(?:'|&#39;|&apos;|&#x27;)")));
  assert.match(generic, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(generic, /collection_letter_sends/);
  assert.doesNotMatch(generic, /does not exist/);

  const pick = renderToStaticMarkup(createElement(UiError, { error: PICK_ONE_TENANT, status: 503 }));
  assert.match(pick, /data-testid="pick-one-tenant"/);
});

test("#622 Collections mobile header drops the 9rem name cap", function () {
  const shell = read("app/components/CollectionsShell.tsx");
  const header = shell.slice(shell.indexOf("lg:hidden"), shell.indexOf("{mobileOpen ?"));
  assert.match(header, /hideMark/);
  assert.doesNotMatch(header, /max-w-\[9rem\]/);
  assert.match(header, /flex min-w-0 flex-1/);
});

test("#622 mobile AI chip keeps aria-label Ask Mike", function () {
  const askHost = read("app/components/CollectionsAskMikeHost.tsx");
  const mobileAsk = askHost.slice(askHost.indexOf("export function CollectionsAskMikeMobileButton"));
  assert.match(mobileAsk, /aria-label="Ask Mike"/);
});
