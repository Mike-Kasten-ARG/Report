import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PICK_ONE_COMPANY, PICK_ONE_TENANT } from "../tenantScopeConstants";
import {
  crmApiUiErrorText,
  crmDisplayLabel,
  crmLooksInternal,
  crmUserFacingError,
  isCrmOpaqueId,
} from "./userFacing";
import { PUBLIC_UI_ERROR_MESSAGE } from "../http/publicErrorMessage";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");

function walkTsx(dir: string, out: string[]): void {
  const names = readdirSync(dir);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    if (name === "node_modules" || name === ".next") continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkTsx(full, out);
      continue;
    }
    if (name.endsWith(".tsx")) out.push(full);
  }
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

test("crmDisplayLabel prefers human names and hides UUIDs", function () {
  assert.equal(crmDisplayLabel("Acme Corp", "YB-1001"), "Acme Corp");
  assert.equal(crmDisplayLabel("", "YB-1001"), "YB-1001");
  assert.equal(crmDisplayLabel("", "11111111-1111-4111-8111-111111111111"), "—");
  assert.equal(crmDisplayLabel("nteCustomerId", "11111111-1111-4111-8111-111111111111", "Account"), "Account");
  assert.equal(isCrmOpaqueId("11111111-1111-4111-8111-111111111111"), true);
  assert.equal(isCrmOpaqueId("YB-1001"), false);
  assert.equal(isCrmOpaqueId(""), true);
});

test("crmUserFacingError strips table names, env vars, and GRANT leftovers", function () {
  assert.equal(
    crmUserFacingError("CRM_DATABASE_URL is not set"),
    "Ask Mike CRM is not connected yet. Nothing was invented."
  );
  assert.equal(
    crmUserFacingError("CRM tables must use CRM_DATABASE_URL, not DATABASE_URL"),
    "Ask Mike CRM is not connected yet. Nothing was invented."
  );
  assert.equal(
    crmUserFacingError("TODO(backend): GRANT SELECT ON public.crm_activities to the CRM_DATABASE_URL role"),
    "You don’t have permission to view this right now."
  );
  assert.equal(
    crmUserFacingError("public.nte_contacts was not found on CRM_DATABASE_URL"),
    "This list isn’t available yet. Try again later."
  );
  assert.equal(crmUserFacingError(PICK_ONE_TENANT), PICK_ONE_COMPANY);
  assert.equal(crmUserFacingError(PICK_ONE_COMPANY), PICK_ONE_COMPANY);
  assert.equal(crmUserFacingError("Company / account name is required."), "Company / account name is required.");
  assert.equal(crmUserFacingError("opportunityId is required"), "Something went wrong. Try again.");
  assert.equal(crmUserFacingError("relation does not exist"), "This list isn’t available yet. Try again later.");
  assert.equal(crmLooksInternal("Notes from public.crm_activities"), true);
  assert.equal(crmLooksInternal("Notes and last-touch on Accounts and Contacts."), false);
});

test("crmApiUiErrorText keeps 4xx copy and hides SQL 500s", function () {
  assert.equal(crmApiUiErrorText("Company / account name is required.", 400), "Company / account name is required.");
  assert.equal(
    crmApiUiErrorText("relation public.nte_invoice_h does not exist LEAK-SQL-STACK", 500),
    PUBLIC_UI_ERROR_MESSAGE
  );
  assert.equal(crmApiUiErrorText("fetch failed", 0), PUBLIC_UI_ERROR_MESSAGE);
});

test("customer-facing CRM screens do not leak table names, env vars, or id field labels", function () {
  const files: string[] = [];
  walkTsx(join(root, "crm"), files);
  walkTsx(join(root, "components/crm"), files);
  assert.ok(files.length > 20);
  const leak = /CRM_DATABASE_URL|public\.(crm_|nte_)|nteCustomerId <|<code[^>]*>nteCustomerId|Inform customer id|inform_customer_id|expected_close_date|owner_name on open|label="all_status"/;
  for (let i = 0; i < files.length; i++) {
    const src = stripComments(readFileSync(files[i], "utf8"));
    assert.doesNotMatch(src, leak, files[i].slice(root.length + 1) + " still leaks implementation copy");
    assert.doesNotMatch(src, /Hermes/i, files[i].slice(root.length + 1));
  }
});
