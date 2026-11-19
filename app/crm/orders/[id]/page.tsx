import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import CrmUiError from "../../../components/crm/CrmUiError";
import { crmDisplayLabel } from "../../../lib/crm/userFacing";
import { crmPageError } from "../../../lib/crm/schemaErrors";
import CrmPageAccessNotice from "../../../components/crm/CrmPageAccessNotice";
import { crmPageDenied, resolveCrmPageContext } from "../../../lib/crm/accountsAuth";
import { CRM_QUOTES_HREF } from "../../../lib/crm/opportunityRoutes";
import { getBookedSalesOrder } from "../../../lib/crm/quoteTruth";
import { formatCrmMoney } from "../../../lib/crm/opportunityModel";
import CrmOpportunitiesFrame from "../../opportunities/CrmOpportunitiesFrame";
import { demoPayload } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sales order · Ask Mike CRM",
  description: "Read-only booked sales order.",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ui-card px-4 py-3">
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm text-white">{children}</dd>
    </div>
  );
}

export default async function CrmBookedOrderPage({ params }: { params: { id: string } }) {
  const orderNum = decodeURIComponent(String(params.id || "")).trim();
  if (!orderNum) notFound();

  if (await crmPageDenied()) {
    return (
      <CrmOpportunitiesFrame>
        <CrmPageAccessNotice title="Sales order" />
      </CrmOpportunitiesFrame>
    );
  }

  let error = "";
  let order = null;
  try {
    const ctx = await resolveCrmPageContext();
    order = await demoPayload(
      await getBookedSalesOrder({
        tenantId: ctx.tenantId,
        companyTag: ctx.companyTag,
        orderNum: orderNum,
        includeLines: true,
      })
    );
  } catch (e: any) {
    error = crmPageError(e, "Failed to load booked sales order");
  }

  if (!error && !order) notFound();

  return (
    <CrmOpportunitiesFrame>
      <Link href={CRM_QUOTES_HREF} className="text-sm text-m-text-muted hover:text-white">
        ← Quotes
      </Link>
      {error ? (
        <div className="mt-6">
          <CrmUiError title="Sales order" error={error} />
        </div>
      ) : order ? (
        <>
          <p className="mt-4 text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Booked sales order</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">SO {order.orderNum}</h1>
          <p className="mt-1 text-sm text-m-text-muted">
            Read-only booked sales order
            {order.found ? "" : " — this sales order is no longer open."}
          </p>
          <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Account">
              {order.accountHref ? (
                <Link href={order.accountHref} className="text-m-accent hover:underline">
                  {crmDisplayLabel(order.customerName, order.custNum || order.nteCustomerId, "Account")}
                </Link>
              ) : (
                crmDisplayLabel(order.customerName, order.custNum, "—")
              )}
              {crmDisplayLabel(order.custNum, "", "") ? (
                <p className="mt-1 text-xs text-m-text-muted">Account # {crmDisplayLabel(order.custNum)}</p>
              ) : null}
            </Field>
            <Field label="Order date">{order.ordDate || "—"}</Field>
            <Field label="Writer">{order.writer || "—"}</Field>
            <Field label="Salesman">{order.salesman || "—"}</Field>
            <Field label="$">{formatCrmMoney(order.dollars.ordVal)}</Field>
            <Field label="Merchandise">{formatCrmMoney(order.dollars.mdseTot)}</Field>
            <Field label="Cost">{formatCrmMoney(order.dollars.costTot)}</Field>
            <Field label="GP $">{formatCrmMoney(order.dollars.gp)}</Field>
            <Field label="Tax">{formatCrmMoney(order.dollars.taxAmt)}</Field>
            <Field label="Freight">{formatCrmMoney(order.dollars.freight)}</Field>
            <Field label="Misc">{formatCrmMoney(order.dollars.miscChargeAmt)}</Field>
            <Field label="Warehouse status">{order.allStatus || "—"}</Field>
          </dl>
          <h2 className="mt-10 text-lg font-semibold text-white">Lines</h2>
          <div className="ui-card mt-4 overflow-hidden">
            {order.lines.length ? (
              <div className="overflow-x-auto table-scroll">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead>
                    <tr className="border-b border-m-border">
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Product</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Qty open</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Price</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Net</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">GP</th>
                      <th className="px-4 py-3 text-left font-medium text-m-text-muted">Whse</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.lines.map(function (line, index) {
                      return (
                        <tr key={line.prod + "-" + index} className="border-b border-m-border/50">
                          <td className="px-4 py-3 text-white">{line.prod || "—"}</td>
                          <td className="px-4 py-3 text-white/90">{line.qtyOpen == null ? "—" : line.qtyOpen}</td>
                          <td className="px-4 py-3 text-white/90">{formatCrmMoney(line.price)}</td>
                          <td className="px-4 py-3 text-white/90">{formatCrmMoney(line.netPrice)}</td>
                          <td className="px-4 py-3 text-white/90">{formatCrmMoney(line.gpDollars)}</td>
                          <td className="px-4 py-3 text-white/90">{line.warehouse || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-4 py-6 text-sm text-m-text-muted">
                {order.found ? "No open lines on this sales order." : "Open lines are not available for this sales order."}
              </p>
            )}
          </div>
        </>
      ) : null}
    </CrmOpportunitiesFrame>
  );
}
