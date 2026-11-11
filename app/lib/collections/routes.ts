/**
 * Collections chrome routes.
 * Landing / command center is /collections (CRM-style KPI strip + launch cards).
 * COLLECTIONS_HOME_HREF stays the Aging Dashboard at /collections/homepage
 * (Coder 1 owns UI + GET /api/collections/aging). Do not retarget that path.
 * Task List keeps the existing queue. Letters is Coder 2 — pass ?bucket= for drills.
 * Letter types is the master catalog (templates PDF generation reads).
 * Document settings is company letterhead + sender name for the print pack.
 *
 * Customer 360 deep links (Task List + Letters): import customer360Href from
 * `../mikes360/customerHref`. Query param is `customer` on `/mikes-360/customer`.
 *
 * Letters worklist priority:
 *   score = dollars × agingBand × (1 + brokenPromiseCount)
 * from `./worklistPriority` + Coder 5 `GET /api/collections/promises/summary`.
 * Task List keeps high/medium/normal.
 */

import type { IconName } from "../icons";

export {
  MIKES_360_CUSTOMER_HREF,
  MIKES_360_CUSTOMER_QUERY_PARAM,
  customer360Href,
  customer360Id,
} from "../mikes360/customerHref";

/** Command-center landing (product switcher + Home nav). */
export const COLLECTIONS_LANDING_HREF = "/collections";
/** Aging Dashboard. LIVE name — do not retarget to the command center. */
export const COLLECTIONS_HOME_HREF = "/collections/homepage";
export const COLLECTIONS_AGING_HREF = COLLECTIONS_HOME_HREF;
export const COLLECTIONS_TASK_LIST_HREF = "/collections/task-list";
export const COLLECTIONS_OVER_PROMISE_HREF = "/collections/over-promise";
export const COLLECTIONS_LETTERS_HREF = "/collections/letters";
export const COLLECTIONS_LETTER_TYPES_HREF = "/collections/letter-types";
export const COLLECTIONS_LETTERHEAD_HREF = "/collections/letterhead";
export const COLLECTIONS_NOTES_HREF = "/collections/notes";
export const COLLECTIONS_COLLECTORS_HREF = "/collections/collectors";

/** Exceeding-promise worklist API (customer open AR vs collection_promises). */
export const COLLECTIONS_OVER_PROMISE_API = "/api/collections/over-promise";
/** Collector roster + ownership desk. */
export const COLLECTIONS_COLLECTORS_API = "/api/collections/collectors";
export const COLLECTIONS_ASSIGNMENTS_API = "/api/collections/assignments";
export const COLLECTIONS_ASSIGNMENTS_HISTORY_API = "/api/collections/assignments/history";

/** Manager strip API consumed by Homepage + Task List (not Letters). */
export const COLLECTIONS_MANAGER_STRIP_HREF = "/api/collections/manager-strip";

/** Aging buckets Coder 1 drills into Letters with. */
export const LETTER_BUCKET_IDS = ["current", "1-30", "30-60", "60-90", "90-120", "120+"] as const;
export type LetterBucketId = (typeof LETTER_BUCKET_IDS)[number];

export type CollectionsNavItem = {
  id:
    | "home"
    | "homepage"
    | "task-list"
    | "collectors"
    | "over-promise"
    | "letters"
    | "letter-types"
    | "letterhead"
    | "notes";
  name: string;
  path: string;
  icon: IconName;
};

export const COLLECTIONS_NAV: CollectionsNavItem[] = [
  {
    id: "home",
    name: "Home",
    path: COLLECTIONS_LANDING_HREF,
    icon: "home",
  },
  {
    id: "homepage",
    name: "Homepage (Aging)",
    path: COLLECTIONS_HOME_HREF,
    icon: "bar-chart-3",
  },
  {
    id: "task-list",
    name: "Task List",
    path: COLLECTIONS_TASK_LIST_HREF,
    icon: "circle-check",
  },
  {
    id: "collectors",
    name: "Collectors",
    path: COLLECTIONS_COLLECTORS_HREF,
    icon: "user",
  },
  {
    id: "over-promise",
    name: "Exceeding promise",
    path: COLLECTIONS_OVER_PROMISE_HREF,
    icon: "triangle-alert",
  },
  {
    id: "letters",
    name: "Letters",
    path: COLLECTIONS_LETTERS_HREF,
    icon: "mail",
  },
  {
    id: "letter-types",
    name: "Letter types",
    path: COLLECTIONS_LETTER_TYPES_HREF,
    icon: "file-pen",
  },
  {
    id: "letterhead",
    name: "Document settings",
    path: COLLECTIONS_LETTERHEAD_HREF,
    icon: "image",
  },
  {
    id: "notes",
    name: "Notes",
    path: COLLECTIONS_NOTES_HREF,
    icon: "notebook",
  },
];

export function isLetterBucketId(value: string): value is LetterBucketId {
  return LETTER_BUCKET_IDS.indexOf(value as LetterBucketId) >= 0;
}

/** `/collections/letters?bucket=current` (and the other five buckets). */
export function collectionsLettersHref(bucket?: string | null): string {
  const id = String(bucket || "").trim();
  if (!id) return COLLECTIONS_LETTERS_HREF;
  return COLLECTIONS_LETTERS_HREF + "?bucket=" + encodeURIComponent(id);
}

/** `/collections/notes?customer=C1&name=Acme&type=call_log` */
export function collectionsNotesHref(opts?: {
  customer?: string | null;
  name?: string | null;
  type?: string | null;
}): string {
  const params = new URLSearchParams();
  const customer = String((opts && opts.customer) || "").trim();
  const name = String((opts && opts.name) || "").trim();
  const type = String((opts && opts.type) || "").trim();
  if (customer) params.set("customer", customer);
  if (name) params.set("name", name);
  if (type && type !== "all") params.set("type", type);
  const qs = params.toString();
  return qs ? COLLECTIONS_NOTES_HREF + "?" + qs : COLLECTIONS_NOTES_HREF;
}

/**
 * Letters deep-link with optional aging bucket and customer number.
 * Letters filters on `customer` (same identity as Customer 360).
 */
export function collectionsLettersWorkHref(opts?: {
  bucket?: string | null;
  customerId?: string | null;
}): string {
  const params = new URLSearchParams();
  const bucket = String((opts && opts.bucket) || "").trim();
  const customerId = String((opts && opts.customerId) || "").trim();
  if (bucket) params.set("bucket", bucket);
  if (customerId && customerId.toLowerCase() !== "unknown") params.set("customer", customerId);
  const qs = params.toString();
  return qs ? COLLECTIONS_LETTERS_HREF + "?" + qs : COLLECTIONS_LETTERS_HREF;
}

export function letterBucketFromSearch(searchParams: { bucket?: string | string[] } | null | undefined): string {
  if (!searchParams) return "";
  const raw = searchParams.bucket;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || "").trim();
}

export function isCollectionsLandingPath(pathname: string): boolean {
  const current = pathname || "";
  return current === COLLECTIONS_LANDING_HREF || current === COLLECTIONS_LANDING_HREF + "/";
}

export function collectionsNavActive(pathname: string, path: string): boolean {
  const current = pathname || "";
  if (path === COLLECTIONS_LANDING_HREF) {
    return isCollectionsLandingPath(current);
  }
  return current === path || current.startsWith(path + "/");
}
