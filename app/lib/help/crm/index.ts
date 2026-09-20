import type { HelpArticle } from "../types";
import { CRM_ACCOUNTS_ARTICLE } from "./accounts";
import { CRM_ASK_MIKE_PREDICT_ARTICLE } from "./askMikePredict";
import { CRM_AUDIT_ARTICLE } from "./audit";
import { CRM_CONTACTS_ARTICLE } from "./contacts";
import { CRM_EMAIL_CALENDAR_ARTICLE } from "./emailCalendar";
import { CRM_FIELD_PATH_ARTICLE } from "./fieldPath";
import { CRM_NEAR_ME_ARTICLE } from "./nearMe";
import { CRM_OPEN_OPPS_ARTICLE } from "./openOpps";
import { CRM_OVERVIEW_ARTICLE } from "./overview";
import { CRM_PROSPECTS_ARTICLE } from "./prospects";
import { CRM_QUOTES_ARTICLE } from "./quotes";
import { CRM_VARIANCE_ARTICLE } from "./variance";
import { CRM_COACHING_ARTICLE } from "./coaching";

/** Planned CRM Help slugs under /settings/help/crm/… */
export const CRM_HELP_ARTICLE_SLUGS = [
  "overview",
  "accounts",
  "contacts",
  "prospects",
  "open-opps",
  "quotes",
  "audit",
  "today",
  "near-me",
  "variance",
  "email-calendar",
  "ask-mike-predict",
  "coaching",
] as const;

export type CrmHelpArticleSlug = (typeof CRM_HELP_ARTICLE_SLUGS)[number];

/** Full Ask Mike CRM Help catalog. Overview stays first so the CRM tab lands here. */
export const CRM_HELP_ARTICLES: HelpArticle[] = [
  CRM_OVERVIEW_ARTICLE,
  CRM_ACCOUNTS_ARTICLE,
  CRM_CONTACTS_ARTICLE,
  CRM_PROSPECTS_ARTICLE,
  CRM_OPEN_OPPS_ARTICLE,
  CRM_QUOTES_ARTICLE,
  CRM_AUDIT_ARTICLE,
  CRM_FIELD_PATH_ARTICLE,
  CRM_NEAR_ME_ARTICLE,
  CRM_VARIANCE_ARTICLE,
  CRM_EMAIL_CALENDAR_ARTICLE,
  CRM_ASK_MIKE_PREDICT_ARTICLE,
  CRM_COACHING_ARTICLE,
];

export {
  CRM_ACCOUNTS_ARTICLE,
  CRM_ASK_MIKE_PREDICT_ARTICLE,
  CRM_AUDIT_ARTICLE,
  CRM_CONTACTS_ARTICLE,
  CRM_EMAIL_CALENDAR_ARTICLE,
  CRM_FIELD_PATH_ARTICLE,
  CRM_NEAR_ME_ARTICLE,
  CRM_OPEN_OPPS_ARTICLE,
  CRM_OVERVIEW_ARTICLE,
  CRM_PROSPECTS_ARTICLE,
  CRM_QUOTES_ARTICLE,
  CRM_VARIANCE_ARTICLE,
  CRM_COACHING_ARTICLE,
};
