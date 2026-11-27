"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import InvoiceDoc from "../../../../components/service/invoices/InvoiceDoc";
import { type InvoiceDetailDto } from "../../../../lib/service/dView";

export default function PrintInvoicePage() {
  const params = useParams<{ id: string }>();
  const [invoice, setInvoice] = useState<InvoiceDetailDto | null>(null);

  useEffect(function () {
    fetch("/api/service/invoices/" + encodeURIComponent(params.id))
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (body.invoice) setInvoice(body.invoice);
      });
  }, [params.id]);

  useEffect(function () {
    if (!invoice) return;
    const timer = window.setTimeout(function () {
      window.print();
    }, 400);
    return function () {
      window.clearTimeout(timer);
    };
  }, [invoice]);

  if (!invoice) return <p className="p-6">Loading…</p>;
  return (
    <div className="service-print-doc fixed inset-0 z-[60] overflow-auto bg-white p-6 text-slate-900">
      <InvoiceDoc invoice={invoice} print />
    </div>
  );
}
