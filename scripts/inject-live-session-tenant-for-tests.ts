/**
 * Test-runner injection for the live JWT-tenant and JWT-user lookups.
 * ALS runWithFindActiveTenantForTests / runWithFindLiveSessionUserForTests
 * still win (deleted / deactivated cases).
 */
import { installLiveSessionTenantForTests } from "../app/lib/auth/activeSessionTenantState";
import { installLiveSessionUserForTests } from "../app/lib/auth/liveSessionUser";

installLiveSessionTenantForTests();
installLiveSessionUserForTests();

// briefing.internal HMAC is derived from CRON_SECRET. Tests that call
// internalBriefRequest need a non-empty value; fail-closed cases unset it.
if (!String(process.env.CRON_SECRET || "").trim()) {
  process.env.CRON_SECRET = "askmike-test-cron-secret";
}
