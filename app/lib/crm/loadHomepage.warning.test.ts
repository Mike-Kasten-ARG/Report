import assert from "node:assert/strict";
import { test } from "node:test";
import { TenantAuthError } from "../auth/tenantAuthError";
import { CRM_GENERIC_SETUP, CRM_SELECT_TENANT } from "./schemaErrors";
import { homepageWarningText } from "./loadHomepage";

const SETUP =
  "TODO(backend): GRANT SELECT, INSERT, UPDATE ON public.crm_opportunities to the CRM_DATABASE_URL role (see app/lib/crm/schema.sql). Do not CREATE this Inform table from the app.";
const SQL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';

test("CRM homepage warningText uses curated setup copy, never TODO or SQL", function () {
  const setup = homepageWarningText(new Error(SETUP), "Open opportunities");
  assert.equal(setup, "Open opportunities: " + CRM_GENERIC_SETUP);
  assert.equal(setup.indexOf("TODO(backend)") < 0, true);
  assert.equal(setup.indexOf("GRANT") < 0, true);
  assert.equal(setup.indexOf("crm_opportunities") < 0, true);

  const timeout = homepageWarningText(new Error(SQL), "Open opportunities");
  assert.equal(timeout, "Could not load Open opportunities.");
  assert.equal(timeout.indexOf("zz_sentinel_c") < 0, true);
  assert.equal(timeout.indexOf("SELECT") < 0, true);

  assert.equal(
    homepageWarningText(new Error("permission denied for table crm_opportunities"), "Prospects"),
    "Prospects: " + CRM_GENERIC_SETUP
  );

  assert.equal(
    homepageWarningText(new TenantAuthError(403, CRM_SELECT_TENANT), "Open opportunities"),
    CRM_SELECT_TENANT
  );
  assert.equal(homepageWarningText(new Error(CRM_SELECT_TENANT), "Open opportunities"), CRM_SELECT_TENANT);
});
