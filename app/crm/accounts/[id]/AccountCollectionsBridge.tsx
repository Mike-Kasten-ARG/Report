import Link from "next/link";
import CustomerLogoUploader from "../../../components/collections/CustomerLogoUploader";
import {
  crmCollectionsAgingHref,
  crmCollectionsLettersHref,
  crmCollectionsTaskListHref,
  type CrmCollectionsPtpCounts,
} from "../../../lib/crm/collectionsBridge";

function countLabel(n: number, singular: string, plural: string) {
  return n + " " + (n === 1 ? singular : plural);
}

export default function AccountCollectionsBridge({
  customerId,
  customerName,
  bucket,
  ptp,
}: {
  customerId: string;
  customerName?: string;
  bucket?: string | null;
  ptp: CrmCollectionsPtpCounts | null;
}) {
  const agingHref = crmCollectionsAgingHref();
  const lettersHref = crmCollectionsLettersHref({ customerId: customerId, bucket: bucket });
  const taskListHref = crmCollectionsTaskListHref();

  return (
    <section className="ui-card mt-6 px-4 py-4" aria-labelledby="crm-collections-heading">
      <p id="crm-collections-heading" className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">
        Collections
      </p>
      <p className="mt-2 text-sm text-m-text-muted">
        {customerId ? (
          <>
            Deep-links use Collections <code className="text-white/80">cust_num</code>{" "}
            <code className="text-white/80">{customerId}</code>.
          </>
        ) : (
          <>
            Aging and Task List are available without a customer number. Letters filter and open PTP need{" "}
            <code className="text-white/80">inform_customer_id</code> / <code className="text-white/80">cust_num</code>.
          </>
        )}
      </p>
      {ptp ? (
        <p className="mt-3 text-sm text-white" data-testid="crm-collections-ptp">
          Open PTP {countLabel(ptp.openPromiseCount, "promise", "promises")}
          {ptp.brokenPromiseCount > 0
            ? " · " + countLabel(ptp.brokenPromiseCount, "broken PTP", "broken PTPs")
            : ""}
        </p>
      ) : customerId ? (
        <p className="mt-3 text-sm text-m-text-muted">Open PTP count unavailable.</p>
      ) : null}
      {customerId ? (
        <div className="mt-4">
          <CustomerLogoUploader customerId={customerId} customerName={customerName} />
        </div>
      ) : null}
      <nav className="mt-4 flex flex-wrap gap-3" aria-label="Collections">
        <Link href={agingHref} className="ui-btn px-4" data-collections-link="aging">
          Aging
        </Link>
        <Link href={lettersHref} className="ui-btn px-4" data-collections-link="letters">
          Letters
        </Link>
        <Link href={taskListHref} className="ui-btn px-4" data-collections-link="task-list">
          Task List
        </Link>
      </nav>
    </section>
  );
}
