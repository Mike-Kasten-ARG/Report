import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Customer360Link from "../../../components/Customer360Link";
import CustomerVarianceSection from "../../../components/mikes360/CustomerVarianceSection";
import AccountActivitySlot from "../../../components/crm/AccountActivitySlot";
import CrmCallButton from "../../../components/crm/CrmCallButton";
import CrmFieldQuickActions from "../../../components/crm/CrmFieldQuickActions";
import CrmFieldStickyActions from "../../../components/crm/CrmFieldStickyActions";
import CrmVisitOutcomeSlot from "../../../components/crm/CrmVisitOutcomeSlot";
import CrmVoiceNoteSlot from "../../../components/crm/CrmVoiceNoteSlot";
import PrepThisMeetingButton from "../../../components/crm/PrepThisMeetingButton";
import { UiError } from "../../../components/UiStates";
import { getCrmAccount } from "../../../lib/crm/accounts";
import { resolveCrmPageContext } from "../../../lib/crm/accountsAuth";
import {
  CRM_ACCOUNTS_HREF,
  crmAccount360Href,
  crmAccountVarianceApiHref,
  crmContactsHref,
} from "../../../lib/crm/accountsRoutes";
import { crmCollectionsCustomerId } from "../../../lib/crm/collectionsBridge";
import { crmTelHref } from "../../../lib/crm/fieldSales";
import CrmAccountsFrame from "../CrmAccountsFrame";
import { demoPayload } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Account · Ask Mike CRM",
  description: "CRM account detail from public.nte_customer.",
};

function Field({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div className="ui-card px-4 py-3">
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm text-white">
        {href && value ? (
          <a href={href} className="font-medium text-m-accent hover:underline">
            {value}
          </a>
        ) : (
          value || "—"
        )}
      </dd>
    </div>
  );
}

export default async function CrmAccountDetailPage({ params }: { params: { id: string } }) {
  const nteCustomerId = decodeURIComponent(String(params.id || "")).trim();
  if (!nteCustomerId) notFound();

  let error = "";
  let account = null;
  let tenantId = "";
  try {
    const ctx = await resolveCrmPageContext();
    tenantId = ctx.tenantId;
    account = await demoPayload(await getCrmAccount({ tenantId: tenantId, nteCustomerId: nteCustomerId, scope: ctx.scope }));
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load CRM account";
  }

  if (!error && !account) notFound();

  const collectionsCustomerId = account ? crmCollectionsCustomerId(account) : "";

  return (
    <CrmAccountsFrame>
      <Link href={CRM_ACCOUNTS_HREF} className="text-sm text-m-text-muted hover:text-white">
        ← Accounts
      </Link>
      {error ? (
        <div className="mt-6">
          <UiError title="Account" error={error} />
        </div>
      ) : account ? (
        <>
          <p className="mt-4 text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Account</p>
          <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight text-white">
            {account.name || "Untitled account"}
          </h1>
          <p className="mt-1 break-words text-sm text-m-text-muted">
            nteCustomerId <code className="text-white/80">{account.nteCustomerId}</code>
          </p>
          <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Account number" value={account.accountNumber} />
            <Field label="Status" value={account.status} />
            <Field label="Phone" value={account.phone} href={crmTelHref(account.phone) || undefined} />
            <Field
              label="Email"
              value={account.email}
              href={account.email ? "mailto:" + account.email : undefined}
            />
            <Field label="Credit hold" value={account.creditHold ? "Hold" : "OK"} />
            <Field label="Inform customer id" value={account.informCustomerId} />
          </dl>
          <CrmFieldStickyActions>
            <CrmFieldQuickActions
              phone={account.phone}
              accountId={account.nteCustomerId}
              accountName={account.name}
              openHref={crmContactsHref(account.nteCustomerId)}
            />
          </CrmFieldStickyActions>
          <div className="mt-6 flex flex-wrap gap-3">
            <CrmCallButton phone={account.phone} className="ui-btn-primary min-h-11 px-4" />
            <CrmVoiceNoteSlot accountId={account.nteCustomerId} accountName={account.name} />
            <CrmVisitOutcomeSlot accountId={account.nteCustomerId} accountName={account.name} />
            {crmAccount360Href(account.informCustomerId) ? (
              <Customer360Link customerId={account.informCustomerId} className="ui-btn-primary min-h-11 px-4">
                Open Customer 360
              </Customer360Link>
            ) : (
              <p className="text-sm text-m-text-muted">
                Customer 360 is available when <code className="text-white/80">inform_customer_id</code> is set.
              </p>
            )}
            <Link href={crmContactsHref(account.nteCustomerId)} className="ui-btn min-h-11 px-4">
              Contacts
            </Link>
            <PrepThisMeetingButton
              accountId={account.nteCustomerId}
              accountName={account.name}
              className="ui-btn-primary min-h-11 px-4"
            />
          </div>
          {collectionsCustomerId ? (
            <CustomerVarianceSection chrome="crm" apiHref={crmAccountVarianceApiHref(account.nteCustomerId)} />
          ) : (
            <section className="ui-card mt-6 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Variance</p>
              <p className="mt-2 text-sm text-m-text-muted">
                YTD vs prior-year YTD needs <code className="text-white/80">inform_customer_id</code> /{" "}
                <code className="text-white/80">cust_num</code> so we can read invoice lines.
              </p>
            </section>
          )}
        </>
      ) : null}
      {account ? (
        <div className="pb-24 md:pb-0">
          <AccountActivitySlot nteCustomerId={account.nteCustomerId} accountName={account.name} />
        </div>
      ) : null}
    </CrmAccountsFrame>
  );
}
