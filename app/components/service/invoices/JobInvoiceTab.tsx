"use client";

import { useCallback, useEffect, useState } from "react";
import PickOneTenantNotice from "../../PickOneTenantNotice";
import JobTabSkeleton from "../JobTabSkeleton";
import { formatMoney, type EstimateDetailDto, type InvoiceDetailDto } from "../../../lib/service/dView";
import { isPickOneTenantError } from "../../../lib/tenantScopeConstants";
import { serviceJobHref } from "../../../lib/service/routes";
import InvoiceDoc from "./InvoiceDoc";
import RecordPayment from "./RecordPayment";

export default function JobInvoiceTab({
  jobId,
  onChanged,
}: {
  jobId: string;
  onChanged?: () => void;
}) {
  const [invoice, setInvoice] = useState<InvoiceDetailDto | null>(null);
  const [sold, setSold] = useState<EstimateDetailDto | null>(null);
  const [pickOne, setPickOne] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async function () {
    try {
      setError("");
      const invRes = await fetch("/api/service/invoices?jobId=" + encodeURIComponent(jobId));
      const invBody = await invRes.json().catch(function () {
        return {};
      });
      if (invRes.status === 400 && isPickOneTenantError(invBody)) {
        setPickOne(true);
        return;
      }
      if (!invRes.ok) {
        setError(invBody.error || "Could not load invoice");
        return;
      }
      const rows = invBody.invoices || [];
      if (rows[0]) {
        const detail = await fetch("/api/service/invoices/" + encodeURIComponent(rows[0].id));
        const packed = await detail.json().catch(function () {
          return {};
        });
        if (!detail.ok) {
          setError(packed.error || "Could not load invoice");
          return;
        }
        setInvoice(packed.invoice || null);
        return;
      }
      setInvoice(null);
      const estRes = await fetch("/api/service/estimates?jobId=" + encodeURIComponent(jobId));
      const estBody = await estRes.json().catch(function () {
        return {};
      });
      if (!estRes.ok) {
        setError(estBody.error || "Could not load invoice");
        return;
      }
      const soldRow = (estBody.estimates || []).find(function (row: { status: string }) {
        return row.status === "sold";
      });
      if (soldRow) {
        const detail = await fetch("/api/service/estimates/" + encodeURIComponent(soldRow.id));
        const packed = await detail.json().catch(function () {
          return {};
        });
        if (!detail.ok) {
          setError(packed.error || "Could not load invoice");
          return;
        }
        setSold(packed.estimate || null);
      } else {
        setSold(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load invoice");
    } finally {
      setLoaded(true);
    }
  }, [jobId]);

  useEffect(function () {
    load();
  }, [load]);

  if (pickOne) return <PickOneTenantNotice title="Invoice" />;
  if (error) {
    return (
      <div>
        <p className="text-sm text-rose-800 dark:text-rose-300">{error}</p>
        <button
          type="button"
          className="mt-2 text-sm text-m-text underline"
          onClick={function () {
            setLoaded(false);
            load();
          }}
        >
          Retry
        </button>
      </div>
    );
  }
  if (!loaded) {
    return <JobTabSkeleton label="Loading invoice" />;
  }
  if (invoice) {
    return (
      <div>
        <InvoiceDoc invoice={invoice} jobHref={serviceJobHref(jobId)} />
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
            if (onChanged) onChanged();
          }}
        />
      </div>
    );
  }
  if (sold) {
    const option = sold.options.find(function (o) {
      return o.id === sold.soldOptionId;
    });
    return (
      <div className="rounded-xl border border-m-border bg-m-card p-6">
        <p>
          {option ? option.name : "An option"} was approved by {sold.signedBy} for {option ? formatMoney(option.totals.total) : ""}.
        </p>
        <button
          type="button"
          className="mt-4 rounded-lg bg-m-accent px-4 py-2 text-sm font-medium text-m-on-accent"
          onClick={async function () {
            const res = await fetch("/api/service/invoices", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ estimateId: sold.id }),
            });
            const packed = await res.json();
            if (packed.invoice) {
              setInvoice(packed.invoice);
              if (onChanged) onChanged();
            }
          }}
        >
          Create invoice
        </button>
      </div>
    );
  }
  return <p className="text-sm text-m-text-muted">No sold estimate on this job yet.</p>;
}
