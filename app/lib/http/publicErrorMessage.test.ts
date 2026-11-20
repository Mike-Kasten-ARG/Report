import assert from "node:assert/strict";
import { test } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;
import AskMikeAdminErrorState from "../../components/admin/AskMikeAdminErrorState";
import {
  TENANT_SLUG_SPACES,
  TENANT_SLUG_TAKEN,
  TENANT_TAG_HAS_DATA,
  TENANT_TAG_TAKEN,
} from "../auth/tenantMaster";
import {
  FORBIDDEN_TENANT,
  PICK_ONE_COMPANY,
  PICK_ONE_TENANT,
  TENANT_NOT_IN_MEMBERSHIPS,
} from "../tenantScopeConstants";
import {
  adminUiErrorText,
  apiUiErrorText,
  INTERNAL_ERROR_MESSAGE,
  loggedGenericError,
  PUBLIC_UI_ERROR_HEADING,
  PUBLIC_UI_ERROR_MESSAGE,
  publicUiErrorText,
} from "./publicErrorMessage";

const TENANT_SLUG_FORMAT = "Slug must be 1–32 letters, numbers, underscore, or hyphen.";
const CURATED_660 = [
  TENANT_SLUG_TAKEN,
  TENANT_SLUG_SPACES,
  TENANT_SLUG_FORMAT,
  TENANT_TAG_TAKEN,
  TENANT_TAG_HAS_DATA,
];

const SQL_LEAK = "relation public.nte_invoice_h does not exist LEAK-SQL-STACK";
const PARSE_LEAK = "Unexpected token 'R', \"RAW_DB_ERR\"... is not valid JSON";

test("shared UI error heading is not API Error", function () {
  assert.equal(PUBLIC_UI_ERROR_HEADING, "Couldn't load");
  assert.notEqual(PUBLIC_UI_ERROR_HEADING, "API Error");
});

test("publicUiErrorText is generic for every non-Pick-one string", function () {
  assert.equal(publicUiErrorText("Internal Server Error"), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(publicUiErrorText(SQL_LEAK), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(publicUiErrorText(PARSE_LEAK), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(publicUiErrorText(INTERNAL_ERROR_MESSAGE), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(publicUiErrorText(FORBIDDEN_TENANT), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(publicUiErrorText(PICK_ONE_TENANT), PICK_ONE_TENANT);
  assert.equal(publicUiErrorText(PICK_ONE_COMPANY), PICK_ONE_COMPANY);
  assert.equal(publicUiErrorText({ error: PICK_ONE_TENANT, code: "PICK_ONE_TENANT" }), PICK_ONE_TENANT);
  assert.equal(publicUiErrorText(SQL_LEAK + " " + PICK_ONE_TENANT + " stack"), PICK_ONE_TENANT);
  assert.equal(publicUiErrorText("setup failed: " + PICK_ONE_COMPANY), PICK_ONE_COMPANY);
});

test("apiUiErrorText keeps 4xx and 503 API copy and hides 5xx/network/parse SQL", function () {
  const dup = "A letter type with that key already exists.";
  const logo = "Logo image could not be read. Try a simpler PNG or JPEG.";
  assert.equal(apiUiErrorText(dup, 400), dup);
  assert.equal(apiUiErrorText(logo, 400), logo);
  assert.equal(apiUiErrorText("Collector assignment is not available yet.", 503), "Collector assignment is not available yet.");
  assert.equal(
    apiUiErrorText(
      "Collections setup/permissions are incomplete. Ask the database owner to grant the app role and create missing tables.",
      503
    ),
    "Collections setup/permissions are incomplete. Ask the database owner to grant the app role and create missing tables."
  );
  assert.equal(apiUiErrorText(SQL_LEAK, 500), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(apiUiErrorText(SQL_LEAK, 0), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(apiUiErrorText(PARSE_LEAK), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(apiUiErrorText(INTERNAL_ERROR_MESSAGE, 500), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(apiUiErrorText(PICK_ONE_TENANT, 403), PICK_ONE_TENANT);
});

test("loggedGenericError logs detail and returns the fallback", function () {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const out = loggedGenericError(new Error(SQL_LEAK), "Send failed", "cron/ask-schedules");
    assert.equal(out, "Send failed");
    assert.equal(out.indexOf(SQL_LEAK) < 0, true);
    assert.ok(logged.length >= 1);
    const args = logged[0] as unknown[];
    const detail = args && args[1];
    assert.equal(detail instanceof Error ? detail.message : String(detail), SQL_LEAK);
  } finally {
    console.error = original;
  }
});

test("adminUiErrorText keeps Pick-one, TenantAuthError, and curated form copy", function () {
  assert.equal(adminUiErrorText(PICK_ONE_TENANT), PICK_ONE_TENANT);
  assert.equal(adminUiErrorText(FORBIDDEN_TENANT), FORBIDDEN_TENANT);
  assert.equal(adminUiErrorText(TENANT_NOT_IN_MEMBERSHIPS), TENANT_NOT_IN_MEMBERSHIPS);
  assert.equal(adminUiErrorText("Couldn't save: invalid email"), "Couldn't save: invalid email");
  assert.equal(adminUiErrorText("Couldn't save: relation leaked"), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(adminUiErrorText("Username is required."), "Username is required.");
  assert.equal(
    adminUiErrorText("This account does not have Master access. Ask Mike Admin is limited to Master users."),
    "This account does not have Master access. Ask Mike Admin is limited to Master users."
  );
  assert.equal(
    adminUiErrorText("Salesman users need at least one salesperson code from this company's books."),
    "Salesman users need at least one salesperson code from this company's books."
  );
  assert.equal(adminUiErrorText("Tenant not found or inactive"), "Tenant not found or inactive");
  assert.equal(adminUiErrorText("User not found"), "User not found");
  assert.equal(adminUiErrorText("Tenant not found"), "Tenant not found");
  assert.equal(adminUiErrorText("User is not on this tenant"), "User is not on this tenant");
  assert.equal(adminUiErrorText("tenantId is required"), "tenantId is required");
  assert.equal(adminUiErrorText(SQL_LEAK + " " + PICK_ONE_TENANT), PICK_ONE_TENANT);
  assert.equal(adminUiErrorText(SQL_LEAK), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(adminUiErrorText(PARSE_LEAK), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(adminUiErrorText("Internal Server Error"), PUBLIC_UI_ERROR_MESSAGE);
});

test("#660 tenant save copy renders as-is; unlisted strings stay generic", function () {
  for (let i = 0; i < CURATED_660.length; i++) {
    const msg = CURATED_660[i];
    assert.equal(adminUiErrorText(msg), msg);
    const html = renderToStaticMarkup(
      createElement(AskMikeAdminErrorState, { title: "Save failed", error: msg })
    );
    assert.match(html, /Save failed/);
    assert.doesNotMatch(html, /This page could not load/);
    assert.equal(html.indexOf(msg) >= 0, true);
  }
  assert.equal(adminUiErrorText("relation public.tenants leaked"), PUBLIC_UI_ERROR_MESSAGE);
  assert.equal(adminUiErrorText("A tenant with that slug already exists extra"), PUBLIC_UI_ERROR_MESSAGE);
  const leak = renderToStaticMarkup(
    createElement(AskMikeAdminErrorState, { title: "Save failed", error: SQL_LEAK })
  );
  assert.match(leak, /Save failed/);
  assert.match(leak, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(leak, /nte_invoice_h/);
});
