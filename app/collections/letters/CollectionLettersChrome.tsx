import Link from "next/link";
import {
  COLLECTIONS_BUCKETS,
  collectionsBucketHref,
  parseCollectionsBucket,
  type CollectionsBucket,
} from "../../lib/collections/buckets";

function tabClass(active: boolean) {
  return active ? "ui-btn-primary px-3 text-xs" : "ui-btn px-3 text-xs";
}

export default function CollectionLettersChrome({ bucket }: { bucket: CollectionsBucket | null }) {
  return (
    <div className="mb-6">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed Collections</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Collection letters</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
        Select open invoices by aging bucket, assign a letter type, and print the PDF pack. Homepage drills use
        <code className="mx-1 text-white/80">?bucket=0-30|30-60|60-90|90-120|120+</code>
        (omit or <code className="text-white/80">all</code> for unfiltered).
      </p>
      <div className="mt-5">
        <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Aging bucket</p>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Aging bucket">
          <Link href="/collections/letters" role="tab" aria-selected={!bucket} className={tabClass(!bucket)}>
            All
          </Link>
          {COLLECTIONS_BUCKETS.map(function (value) {
            const active = bucket === value;
            return (
              <Link
                key={value}
                href={collectionsBucketHref(value)}
                role="tab"
                aria-selected={active}
                className={tabClass(active)}
              >
                {value}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function lettersBucketFromSearch(searchParams: {
  bucket?: string | string[];
  aging?: string | string[];
}): CollectionsBucket | null {
  const raw = Array.isArray(searchParams.bucket) ? searchParams.bucket[0] : searchParams.bucket;
  const aging = Array.isArray(searchParams.aging) ? searchParams.aging[0] : searchParams.aging;
  return parseCollectionsBucket(raw || aging);
}
