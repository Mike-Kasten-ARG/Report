import assert from "node:assert/strict";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";

(globalThis as { React?: typeof React }).React = React;
import { PUBLIC_UI_ERROR_HEADING, PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";
import { CRM_SELECT_TENANT } from "../../lib/crm/schemaErrors";
import { FORBIDDEN_TENANT, PICK_ONE_COMPANY } from "../../lib/tenantScopeConstants";
import CrmUiError from "./CrmUiError";

const SQL_LEAK = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';

test("CrmUiError renders Select a tenant and pick-one, not the generic box", function () {
  const select = renderToStaticMarkup(createElement(CrmUiError, { error: CRM_SELECT_TENANT }));
  assert.match(select, /data-testid="select-a-tenant"/);
  assert.doesNotMatch(select, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(select, /zz_sentinel/);

  const pick = renderToStaticMarkup(createElement(CrmUiError, { error: PICK_ONE_COMPANY }));
  assert.match(pick, /data-testid="pick-one-company"/);
  assert.doesNotMatch(pick, /data-testid="select-a-tenant"/);
});

test("CrmUiError shows typed Forbidden copy and never driver text", function () {
  const forbidden = renderToStaticMarkup(createElement(CrmUiError, { error: "Forbidden" }));
  assert.match(forbidden, />Forbidden</);
  assert.doesNotMatch(forbidden, /data-testid="select-a-tenant"/);
  assert.doesNotMatch(forbidden, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));

  const tenant = renderToStaticMarkup(createElement(CrmUiError, { error: FORBIDDEN_TENANT }));
  assert.match(tenant, new RegExp(FORBIDDEN_TENANT.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(tenant, /data-testid="select-a-tenant"/);

  const leak = renderToStaticMarkup(createElement(CrmUiError, { error: SQL_LEAK }));
  assert.match(leak, /Couldn(?:'|&#39;|&apos;|&#x27;)t load/);
  assert.match(leak, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(leak, /zz_sentinel_c/);
  assert.doesNotMatch(leak, /does not exist/);
  assert.doesNotMatch(leak, /SELECT customerId/);
});
