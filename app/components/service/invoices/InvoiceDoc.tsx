import { formatMoney, formatServiceLongDate, formatTaxRate, type InvoiceDetailDto } from "../../../lib/service/dView";
import { InvoiceStatusChip } from "../chips";
import "../print.css";

export default function InvoiceDoc({
  invoice,
  print,
  jobHref,
}: {
  invoice: InvoiceDetailDto;
  print?: boolean;
  jobHref?: string;
}) {
  const company = invoice.company;
  const tz = company.timezone;
  return (
    <article
      className={
        print
          ? "service-print-doc rounded-2xl border border-slate-200 bg-white p-6 text-slate-900"
          : "rounded-2xl border border-m-border bg-m-card p-6"
      }
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-lg font-semibold">{company.companyName}</p>
          {company.companyAddress ? <p className="text-sm text-m-text-muted">{company.companyAddress}</p> : null}
        </div>
        <div className="text-right text-sm">
          <p className="font-semibold">Invoice INV-{invoice.number}</p>
          <p className="text-m-text-muted">{formatServiceLongDate(invoice.invoiceDate, tz)}</p>
          {invoice.jobNumber != null ? (
            jobHref && !print ? (
              <a href={jobHref} className="text-m-text underline">
                Job #{invoice.jobNumber}
              </a>
            ) : (
              <p>Job #{invoice.jobNumber}</p>
            )
          ) : null}
          {invoice.estimateNumber != null ? (
            <p className="text-m-text-muted">
              From EST-{invoice.estimateNumber}
              {invoice.optionName ? ", " + invoice.optionName : ""}
            </p>
          ) : null}
          {invoice.customerName ? <p>{invoice.customerName}</p> : null}
          <div className="mt-2 flex justify-end">
            <InvoiceStatusChip status={invoice.status} pendingSync={invoice.pendingSync} print={print} />
          </div>
        </div>
      </header>
      <section className="mt-6">
        <p className="text-xs uppercase tracking-wide text-m-text-muted">Bill to</p>
        <p className="font-medium">{invoice.customerName}</p>
        <p className="text-sm text-m-text-muted">{[invoice.address, invoice.city].filter(Boolean).join(", ")}</p>
      </section>
      <table className="mt-6 w-full text-sm">
        <thead className="border-b border-m-border text-left text-xs uppercase tracking-wide text-m-text-muted">
          <tr>
            <th className="py-2">Description</th>
            <th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map(function (line) {
            return (
              <tr key={line.id} className="border-b border-m-border/60">
                <td className="py-2 pr-4">{line.description}</td>
                <td className="py-2 text-right tabular-nums">{formatMoney(line.amount)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <dl className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
        <div className="flex justify-between">
          <dt className="text-m-text-muted">Subtotal</dt>
          <dd className="tabular-nums">{formatMoney(invoice.subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-m-text-muted">Tax ({formatTaxRate(invoice.taxRate)} on materials)</dt>
          <dd className="tabular-nums">{formatMoney(invoice.tax)}</dd>
        </div>
        <div className="flex justify-between text-base font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatMoney(invoice.total)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-m-text-muted">Paid</dt>
          <dd className="tabular-nums">{formatMoney(invoice.paidTotal)}</dd>
        </div>
        <div className="flex justify-between font-medium">
          <dt>Balance</dt>
          <dd className="tabular-nums">{formatMoney(invoice.balance)}</dd>
        </div>
      </dl>
      {invoice.payments.length ? (
        <section className="mt-6">
          <p className="text-xs uppercase tracking-wide text-m-text-muted">Payments</p>
          <ul className="mt-2 space-y-1 text-sm">
            {invoice.payments.map(function (p) {
              return (
                <li key={p.id} className="flex justify-between">
                  <span>
                    {formatServiceLongDate(p.receivedOn, tz)} · {p.methodLabel}
                    {p.reference ? " · " + p.reference : ""}
                  </span>
                  <span className="tabular-nums">{formatMoney(p.amount)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
