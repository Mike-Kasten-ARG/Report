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
 *     scopeCrmOpportunities,
 *     crmAuthenticatedActor,
 *     crmRecordActorWrites,
 *     crmBookModeBadge,
 *     serializeCrmBookScope,
 *     canViewCrmManagerExceptions,
 *     canEditCrmContactDetails,
 *     canManageCrmAssignments,
 *     assignmentVisibleToScope,
 *     matchTerritoryRule,
 *   } from "../../lib/auth/crmAcl";
 *
 * Visibility is enforced in queries/API (accounts, opportunities, Ask, Predict).
 * Territory / account assignment helpers are here for Coder 5 to consume later.
 * Chrome / roles UI stay with Coder 5. No NTE_* ALTER.
 */

export type { CrmBookModeBadge, CrmBookScope, CrmUserRole, CrmUserSalesmanRow } from "./crmRoles";

export type {
  CrmAccountAssignment,
  CrmAssignmentHistoryEntry,
  CrmAssignmentWrite,
  CrmTerritory,
  CrmTerritoryMatchTarget,
  CrmTerritoryWrite,
} from "../crm/assignment";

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
  crmRecordActorWrites,
  crmBookModeBadge,
  crmScopeAllowsCustomer,
  crmScopeAllowsOpportunity,
  crmScopeAllowsOwner,
  scopeCrmOpportunities,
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

export {
  CRM_ACCOUNT_ASSIGNMENTS_TABLE,
  CRM_ACCOUNT_ASSIGNMENT_HISTORY_TABLE,
  CRM_ASSIGNMENT_SQL,
  CRM_TERRITORIES_TABLE,
  accountsMatchingTerritory,
  assignmentVisibleToScope,
  buildAssignmentHistoryEntry,
  canAssignToSlsman,
  canManageCrmAssignments,
  isAccountReassignment,
  matchTerritoryRule,
  mergeBookCustomerNums,
  parseApplyTerritoryBody,
  parseAssignmentWrite,
  parseTerritoryPatch,
  parseTerritoryWrite,
  serializeCrmAssignment,
  serializeCrmAssignmentHistory,
  serializeCrmTerritory,
} from "../crm/assignment";
