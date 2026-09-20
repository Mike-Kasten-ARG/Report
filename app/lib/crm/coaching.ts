/**
 * Ask Mike CRM manager coaching workspace — client-safe routes + types.
 * Persistence / SQL lives in coachingLoad.ts. No new crm_* table.
 * Hard rule: no pay-split fields or copy. Ask Mike CRM only.
 */

export {
  CRM_COACHING_API,
  CRM_COACHING_HREF,
  CRM_COACHING_STALE_DAYS,
  buildCrmCoaching,
  canViewCrmCoaching,
  coachingEmptyCopy,
  coachingIdentityNote,
  compactCrmCoachingForAsk,
  followUpCompliance,
  formatCoachingPct,
  pastNextAction,
  salespersonInManagerBook,
  salespeopleInManagerBook,
} from "./coachingModel";
export {
  CRM_REP_IDENTITY_SEEDS,
  buildRepIdentityIndex,
  coachingRepIdentitySeeds,
  resolveRepIdentity,
  rollupCoverageByOwner,
} from "./salespersonIdentity";
export type {
  CrmCoachingFollowUp,
  CrmCoachingOpportunity,
  CrmCoachingPayload,
  CrmCoachingSalesperson,
} from "./coachingModel";
