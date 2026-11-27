"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import InvoiceDoc from "../../../components/service/invoices/InvoiceDoc";
import RecordPayment from "../../../components/service/invoices/RecordPayment";
import ServiceDChrome from "../../../components/service/ServiceDChrome";
import { serviceInvoicePrintHref } from "../../../lib/service/routes";
import type { InvoiceDetailDto } from "../../../lib/service/dView";
import { fixtureInvoice } from "../../../lib/service/_d_fixtures";

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const [invoice, setInvoice] = useState<InvoiceDetailDto | null>(null);
  const fixture = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("fixture") === "1";

  useEffect(function () {
    if (fixture) {
      setInvoice(fixtureInvoice(true));
      return;
    }
    fetch("/api/service/invoices/" + encodeURIComponent(params.id))
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (body.invoice) setInvoice(body.invoice);
      });
  }, [fixture, params.id]);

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
      <div className="mb-3">
        <a href={serviceInvoicePrintHref(invoice.id)} className="text-sm text-m-accent hover:underline">
          Print
        </a>
      </div>
      <InvoiceDoc invoice={invoice} jobHref={invoice.jobId ? "/service/jobs/" + invoice.jobId : undefined} />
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
