import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FORBIDDEN_TENANT,
  PICK_ONE_COMPANY,
  PICK_ONE_TENANT,
  TENANT_NOT_IN_MEMBERSHIPS,
} from "../tenantScopeConstants";
import {
  adminUiErrorText,
  INTERNAL_ERROR_MESSAGE,
  PUBLIC_UI_ERROR_MESSAGE,
  publicUiErrorText,
} from "./publicErrorMessage";

const SQL_LEAK = "relation public.nte_invoice_h does not exist LEAK-SQL-STACK";
const PARSE_LEAK = "Unexpected token 'R', \"RAW_DB_ERR\"... is not valid JSON";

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
