import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { TenantAuthError } from "../auth/tenantAuthError";
import { CRM_GENERIC_SETUP, CRM_SELECT_TENANT } from "./schemaErrors";
import { homepageWarningText } from "./loadHomepage";

const here = dirname(fileURLToPath(import.meta.url));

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

test("homepage activity load failure logs a server warning and does not send the raw error", function () {
  const src = readFileSync(join(here, "loadHomepage.ts"), "utf8");
  const at = src.indexOf("settled[3]");
  assert.equal(at >= 0, true);
  const slice = src.slice(at, src.indexOf("const book", at));
  assert.match(slice, /notes = null/);
  assert.match(slice, /console\.warn\("\[crm\/homepage\] Failed to load latest activity notes"\)/);
  assert.doesNotMatch(slice, /reason\.message|String\(\s*settled\[3\]\.reason|homepageWarningText\(settled\[3\]/);
});
