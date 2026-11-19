import assert from "node:assert/strict";
import { test } from "node:test";
import { PUBLIC_SETUP_MESSAGE } from "../auth/setupHttpCopy";
import { TenantAuthError } from "../auth/sessionTenant";
import { homepageWarningText } from "./loadHomepage";

const SETUP =
  "TODO(backend): GRANT SELECT, INSERT, UPDATE ON public.crm_opportunities to the app role";
const TIMEOUT = "canceling statement due to statement timeout";

test("collections homepage warningText uses curated setup copy, never TODO or SQL", function () {
  const setup = homepageWarningText(new Error(SETUP), "Collections KPIs");
  assert.equal(setup, "Collections KPIs: " + PUBLIC_SETUP_MESSAGE);
  assert.equal(setup.indexOf("TODO(backend)") < 0, true);
  assert.equal(setup.indexOf("GRANT") < 0, true);

  const timeout = homepageWarningText(new Error(TIMEOUT), "Collections KPIs");
  assert.equal(timeout, "Could not load Collections KPIs.");
  assert.equal(timeout.indexOf("timeout") < 0, true);

  const missing = homepageWarningText(
    new Error('relation "zz_sentinel_c" does not exist SELECT customerId'),
    "Collections KPIs"
  );
  assert.equal(missing, "Collections KPIs: " + PUBLIC_SETUP_MESSAGE);
  assert.equal(missing.indexOf("zz_sentinel_c") < 0, true);

  const auth = homepageWarningText(new TenantAuthError(403, "Select a tenant"), "Collections KPIs");
  assert.equal(auth, "Select a tenant");
});
