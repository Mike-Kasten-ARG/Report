/**
 * Test-runner injection for the live JWT-tenant and JWT-user lookups.
 * ALS runWithFindActiveTenantForTests / runWithFindLiveSessionUserForTests
 * still win (deleted / deactivated cases).
 */
import { installLiveSessionTenantForTests } from "../app/lib/auth/activeSessionTenantState";
import { installLiveSessionUserForTests } from "../app/lib/auth/liveSessionUser";

installLiveSessionTenantForTests();
installLiveSessionUserForTests();
