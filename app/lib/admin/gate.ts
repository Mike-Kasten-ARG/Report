/**
 * Master-only gate for Ask Mike Admin APIs.
 * Reuses the existing session helpers — do not fork a second ACL.
 * Coder 1 can re-export / wrap this when the Admin shell lands.
 */
export { requireMasterAdmin, requireMasterSession } from "../auth/sessionTenant";
