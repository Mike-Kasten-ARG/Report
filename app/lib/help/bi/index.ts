import { ASK_MIKE_FIRST_ARTICLE } from "../askMikeFirst";
import type { HelpArticle } from "../types";
import { AR_AP_DASH_ARTICLE } from "./arApDash";
import { ASK_MIKE_PREDICT_VOICE_ARTICLE } from "./askMikePredictVoice";
import { FILTERS_AND_TENANTS_ARTICLE } from "./filtersAndTenants";
import { GL_DASH_ARTICLE } from "./glDash";
import { INVENTORY_DASH_ARTICLE } from "./inventoryDash";
import { INVOICE_DASH_ARTICLE } from "./invoiceDash";
import { MIKES_BUILDER_ARTICLE } from "./mikesBuilder";
import {
  CUSTOMER_360_ARTICLE,
  PRODUCT_360_ARTICLE,
  PRODUCT_LINE_360_ARTICLE,
  SALESMAN_360_ARTICLE,
  VENDOR_360_ARTICLE,
} from "./mikes360";
import { MORNING_BRIEF_ARTICLE } from "./morningBrief";
import { OPEN_ORDER_DASH_ARTICLE } from "./openOrderDash";
import { OPERATIONS_DASH_ARTICLE } from "./operationsDash";
import { PURCHASING_DASH_ARTICLE } from "./purchasingDash";
import { RETURNS_DASH_ARTICLE } from "./returnsDash";
import { SCORECARDS_ARTICLE } from "./scorecards";
import { WORKSPACE_ARTICLE } from "./workspace";

/**
 * Ask Mike BI Help catalog.
 * Locked coord slugs first (Coder 4). Extra real-nav dashes follow — no invented modules.
 */
export const BI_HELP_ARTICLES: HelpArticle[] = [
  ASK_MIKE_FIRST_ARTICLE,
  MORNING_BRIEF_ARTICLE,
  INVOICE_DASH_ARTICLE,
  SCORECARDS_ARTICLE,
  CUSTOMER_360_ARTICLE,
  VENDOR_360_ARTICLE,
  SALESMAN_360_ARTICLE,
  PRODUCT_360_ARTICLE,
  PRODUCT_LINE_360_ARTICLE,
  ASK_MIKE_PREDICT_VOICE_ARTICLE,
  WORKSPACE_ARTICLE,
  FILTERS_AND_TENANTS_ARTICLE,
  RETURNS_DASH_ARTICLE,
  GL_DASH_ARTICLE,
  AR_AP_DASH_ARTICLE,
  OPEN_ORDER_DASH_ARTICLE,
  INVENTORY_DASH_ARTICLE,
  OPERATIONS_DASH_ARTICLE,
  PURCHASING_DASH_ARTICLE,
  MIKES_BUILDER_ARTICLE,
];

export const BI_HELP_ARTICLE_SLUGS: string[] = BI_HELP_ARTICLES.map(function (article) {
  return article.slug;
});

/** Coord-lock slugs shared with Coder 3 / 5. Extra BI dashes may follow. */
export const BI_HELP_LOCKED_SLUGS: string[] = [
  "ask-mike-first",
  "morning-brief",
  "invoice-dash",
  "scorecards",
  "customer-360",
  "vendor-360",
  "salesman-360",
  "product-360",
  "product-line-360",
  "ask-mike-predict-voice",
  "workspace",
  "filters-tenants",
];
