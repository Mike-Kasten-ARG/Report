import Link from "next/link";
import {
  COLLECTIONS_BUCKETS,
  parseCollectionsBucket,
  type CollectionsBucket,
} from "../../lib/collections/buckets";
import { COLLECTIONS_LETTERHEAD_HREF, COLLECTIONS_LETTER_TYPES_HREF, collectionsLettersWorkHref } from "../../lib/collections/routes";

function tabClass(active: boolean) {
  return active ? "ui-btn-primary px-3 text-xs" : "ui-btn px-3 text-xs";
}

export default function CollectionLettersChrome({
  bucket,
  customer,
}: {
  bucket: CollectionsBucket | null;
  customer?: string;
}) {
  return (
    <div className="mb-6">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Collections</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-m-text">Collection letters</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
        All aging is the same eligible open AR book as the Aging Dashboard (balance &gt; 0, no silent row cap).
        Select invoices by bucket, assign a letter type, and print the PDF statement. Every selected invoice
        prints — there is no 250-invoice cutoff; long statements continue across pages. Same-customer invoices
        share one letter with a line table, totals, due/promise context, and a remit CTA. Blast email stays one send
        per customer, with recipient / message / PDF preview and a dry-run or mock record — live bulk email is blocked.
        Company letterhead lives on{" "}
        <Link href={COLLECTIONS_LETTERHEAD_HREF} className="text-m-accent-2 underline-offset-2 hover:underline">
          Document settings
        </Link>
        . Template copy is on{" "}
        <Link href={COLLECTIONS_LETTER_TYPES_HREF} className="text-m-accent-2 underline-offset-2 hover:underline">
          Letter types
        </Link>
        . Homepage drills use
        <code className="mx-1 text-m-text/80">?bucket=current|1-30|30-60|60-90|90-120|120+</code>
        (omit or <code className="text-m-text/80">all</code> for unfiltered).
      </p>
      <div className="mt-5">
        <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Aging bucket</p>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Aging bucket">
          <Link
            href={collectionsLettersWorkHref({ customerId: customer })}
            role="tab"
            aria-selected={!bucket}
            className={tabClass(!bucket)}
          >
            All
          </Link>
          {COLLECTIONS_BUCKETS.map(function (value) {
            const active = bucket === value;
            return (
              <Link
                key={value}
                href={collectionsLettersWorkHref({ bucket: value, customerId: customer })}
                role="tab"
                aria-selected={active}
                className={tabClass(active)}
              >
                {value === "current" ? "Current" : value}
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

export function lettersCustomerFromSearch(searchParams: {
  customer?: string | string[];
  customerId?: string | string[];
} | null | undefined): string {
  if (!searchParams) return "";
  const raw = searchParams.customer != null ? searchParams.customer : searchParams.customerId;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || "").trim();
}
