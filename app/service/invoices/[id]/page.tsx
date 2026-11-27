"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import EmailInvoice from "../../../components/service/invoices/EmailInvoice";
import InvoiceDoc from "../../../components/service/invoices/InvoiceDoc";
import RecordPayment from "../../../components/service/invoices/RecordPayment";
import ServiceDChrome from "../../../components/service/ServiceDChrome";
import { serviceInvoicePrintHref, serviceJobHref } from "../../../lib/service/routes";
import type { InvoiceDetailDto } from "../../../lib/service/dView";

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const [invoice, setInvoice] = useState<InvoiceDetailDto | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);

  useEffect(function () {
    fetch("/api/service/invoices/" + encodeURIComponent(params.id))
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (body.invoice) setInvoice(body.invoice);
        setEmailConfigured(!!body.emailConfigured);
      });
  }, [params.id]);

  if (!invoice) {
    return (
      <ServiceDChrome active="invoices" title="Invoice">
        <p className="text-m-text-muted">Loading invoice…</p>
      </ServiceDChrome>
    );
  }

  return (
    <ServiceDChrome active="invoices" title={"INV-" + invoice.number}>
      <p className="mb-3 text-sm text-m-text-muted">{invoice.customerName}</p>
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <a href={serviceInvoicePrintHref(invoice.id)} className="text-sm text-m-text underline">
          Print
        </a>
        <EmailInvoice invoice={invoice} emailConfigured={emailConfigured} />
      </div>
      <InvoiceDoc invoice={invoice} jobHref={invoice.jobId ? serviceJobHref(invoice.jobId) : undefined} />
      <RecordPayment
        invoice={invoice}
        onRecord={async function (input) {
          const res = await fetch("/api/service/payments", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ invoiceId: invoice.id, ...input }),
          });
          const packed = await res.json();
          if (!res.ok) throw new Error(packed.error || "Payment failed");
          setInvoice(packed.invoice);
        }}
      />
    </ServiceDChrome>
  );
}
