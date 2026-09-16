import type { Metadata } from "next";
import Link from "next/link";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import { activityEmptyCopy } from "../../lib/crm/chromeLoad";
import { CRM_ACCOUNTS_HREF, CRM_CONTACTS_HREF } from "../../lib/crm/nav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Activity · MCubed CRM",
  description: "CRM activity feed for accounts and contacts.",
};

export default function CrmActivityPage() {
  const empty = activityEmptyCopy();
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Activity">
        Timeline of calls, notes, and emails across accounts and contacts. Chrome paints immediately — no
        full-book load on open.
      </CrmPageHeader>
      <div className="mt-6">
        <CrmEmptyState
          title={empty.title}
          body={empty.body}
          action={
            <>
              <Link href={CRM_ACCOUNTS_HREF} className="ui-btn-primary px-4">
                Accounts
              </Link>
              <Link href={CRM_CONTACTS_HREF} className="ui-btn px-4">
                Contacts
              </Link>
            </>
          }
        />
      </div>
    </div>
  );
}
