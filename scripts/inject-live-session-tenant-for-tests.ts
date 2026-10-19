/**
 * Test-runner injection for the live JWT-tenant lookup.
 * ALS runWithFindActiveTenantForTests still wins (deleted / deactivated cases).
 */
import { installLiveSessionTenantForTests } from "../app/lib/auth/activeSessionTenantState";

installLiveSessionTenantForTests();
