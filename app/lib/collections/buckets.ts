/**
 * Collections 1.0 aging-bucket contract for homepage drills → /collections/letters.
 * Homepage owns aging charts; this page only consumes ?bucket=.
 *
 * Locked values: 0-30 | 30-60 | 60-90 | 90-120 | 120+
 * Omit, empty, or `all` = unfiltered.
 */

export const COLLECTIONS_BUCKETS = ["0-30", "30-60", "60-90", "90-120", "120+"] as const;

export type CollectionsBucket = (typeof COLLECTIONS_BUCKETS)[number];

const ALIASES: Record<string, CollectionsBucket> = {
  "0-30": "0-30",
  "1-30": "0-30",
  current: "0-30",
  "30-60": "30-60",
  "31-60": "30-60",
  "60-90": "60-90",
  "61-90": "60-90",
  "90-120": "90-120",
  "91-120": "90-120",
  "91-150": "90-120",
  "120+": "120+",
  "120-plus": "120+",
  "150+": "120+",
};

export function parseCollectionsBucket(value: unknown): CollectionsBucket | null {
  const raw = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  if (!raw || raw === "all" || raw === "*") return null;
  const mapped = ALIASES[raw];
  return mapped || null;
}

export function collectionsBucketLabel(bucket: CollectionsBucket | null): string {
  if (!bucket) return "All aging";
  if (bucket === "120+") return "120+ days";
  return bucket + " days";
}

export function collectionsBucketHref(bucket: CollectionsBucket | null): string {
  if (!bucket) return "/collections/letters";
  return "/collections/letters?bucket=" + encodeURIComponent(bucket);
}

/** SQL CASE expression fragment producing locked bucket labels from days past due. */
export function collectionsBucketSqlCase(daysExpr: string): string {
  return (
    "CASE" +
    " WHEN " +
    daysExpr +
    " IS NULL THEN 'Unknown'" +
    " WHEN " +
    daysExpr +
    " <= 30 THEN '0-30'" +
    " WHEN " +
    daysExpr +
    " <= 60 THEN '30-60'" +
    " WHEN " +
    daysExpr +
    " <= 90 THEN '60-90'" +
    " WHEN " +
    daysExpr +
    " <= 120 THEN '90-120'" +
    " ELSE '120+'" +
    " END"
  );
}
