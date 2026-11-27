"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import "../../../../components/service/print.css";
import InvoiceDoc from "../../../../components/service/invoices/InvoiceDoc";
import { type InvoiceDetailDto } from "../../../../lib/service/_d_contract_shims";
import { fixtureInvoice } from "../../../../lib/service/_d_fixtures";

export default function PrintInvoicePage() {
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
    <>
      <style>{`@media print { header, aside, nav, .no-print { display: none !important; } main, .app-main { margin: 0 !important; padding: 0 !important; } body { background: #fff !important; } }`}</style>
      <div className="p-6">
        <InvoiceDoc invoice={invoice} print />
      </div>
    </>
  );
}
