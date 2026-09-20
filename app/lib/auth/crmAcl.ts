/**
 * Ask Mike CRM ACL — Coder 5 import path.
 *
 *   import {
 *     canAccessCrmBook,
 *     canUseCrmAsk,
 *     crmScopeSeesAll,
 *     crmScopeAllowsCustomer,
 *     crmScopeAllowsOwner,
 *     crmScopeAllowsOpportunity,
 *     crmAuthenticatedActor,
 *     crmBookModeBadge,
 *     serializeCrmBookScope,
 *     canViewCrmManagerExceptions,
 *     canEditCrmContactDetails,
 *   } from "../../lib/auth/crmAcl";
 *
 * Visibility is enforced in queries/API (accounts, opportunities, Ask, Predict).
 * Chrome / UI tests stay with Coder 5. No NTE_* ALTER.
 */

export type { CrmBookModeBadge, CrmBookScope, CrmUserRole, CrmUserSalesmanRow } from "./crmRoles";

export {
  CRM_USER_ROLES,
  CRM_USER_SALESMAN_TABLE,
  DEFAULT_CRM_USER_ROLE,
  MASTER_SLSMAN_WILDCARD,
  canAccessCrmBook,
  canEditCrmContactDetails,
  canUseCrmAsk,
  canViewCrmManagerExceptions,
  crmAuthenticatedActor,
  crmBookModeBadge,
  crmScopeAllowsCustomer,
  crmScopeAllowsOpportunity,
  crmScopeAllowsOwner,
  crmScopeSeesAll,
  customerNumsMatch,
  isCrmUserRole,
  isMasterSlsmanWildcard,
  isUnassignedCrmOwner,
  normalizeSalesmanKey,
  parseCrmUserRole,
  resolveCrmBookScope,
  salesmanKeysMatch,
  serializeCrmBookScope,
  textKey,
  uniqueSalesmanKeys,
} from "./crmRoles";
