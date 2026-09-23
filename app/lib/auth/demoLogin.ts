/**
 * Locked customer demo login constants.
 *
 * Coder 4 owns the seed (`scripts/seed-demo-login.mjs`) and the internal
 * rotate README. Coder 2 owns session/JWT so `forceDemo=true` keeps Demo Mode
 * on (Mike's Supply House / #233 overlay). Masters keep the toggle.
 *
 * Password lives in the seed + scripts/README-demo-login.md only — never in
 * public legal, marketing, or unauthenticated routes.
 */

export const DEMO_LOGIN_USERNAME = "Demo";

/** Session / JWT / seed field name. Not is_demo / isDemo. */
export const DEMO_FORCE_DEMO_FIELD = "forceDemo";

/** public.users column that stores forceDemo (same snake_case pattern as is_master). */
export const DEMO_FORCE_DEMO_COLUMN = "force_demo";

export const DEMO_MEMBERSHIP_ROLE = "readonly";

export const DEMO_EXPLORE_PRODUCTS = ["bi", "crm", "collections"] as const;

/** CRM book: manager + wildcard = full tenant explore, not Auth.js master. */
export const DEMO_CRM_BOOK_ROLE = "manager";

export const DEMO_CRM_BOOK_SLSMAN = "*";

export const DEMO_DEFAULT_TENANT_TAG = "yb";
