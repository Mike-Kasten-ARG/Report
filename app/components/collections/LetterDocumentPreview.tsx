type PreviewInvoice = {
  invoiceId: string;
  invoiceDate?: string | null;
  dueDate?: string | null;
  daysPastDue?: number;
  balance?: number;
};

function money(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  return "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function LetterDocumentPreview({
  senderName,
  logoUrl,
  customerName,
  typeName,
  subject,
  greeting,
  body,
  closing,
  asOf,
  invoices,
}: {
  senderName: string;
  logoUrl?: string | null;
  customerName?: string;
  typeName?: string;
  subject?: string;
  greeting?: string;
  body?: string;
  closing?: string;
  asOf?: string;
  invoices?: PreviewInvoice[];
}) {
  const rows =
    invoices && invoices.length
      ? invoices
      : [{ invoiceId: "10442", invoiceDate: "2026-08-01", dueDate: "2026-09-01", daysPastDue: 17, balance: 1250.5 }];
  let total = 0;
  for (let i = 0; i < rows.length; i++) total += Number(rows[i].balance) || 0;
  const sender = senderName.trim() || "Company sender";
  const paragraphs = String(body || "Please review the open invoices below and remit the amount due now.")
    .split(/\n\s*\n/)
    .filter(Boolean);

  return (
    <div className="letter-sheet" data-collections-slot="letter-document-preview">
      <header className="letter-sheet-head">
        <div className="flex items-start justify-between gap-4">
          <div>
            {logoUrl ? (
              <img src={logoUrl} alt="" className="mb-2 max-h-12 max-w-[10rem] object-contain object-left" />
            ) : (
              <p className="letter-sheet-kicker">Company logo</p>
            )}
            <p className="letter-sheet-sender">{sender}</p>
          </div>
          <div className="text-right">
            <p className="letter-sheet-kicker">Customer logo</p>
            <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-neutral-500">
              {typeName || "Collections letter"}
            </p>
            <p className="mt-1 text-xs text-neutral-600">{asOf || "Sep 18, 2026"}</p>
          </div>
        </div>
      </header>

      <p className="letter-sheet-subject">{subject || "Account statement — open invoices"}</p>
      <p className="letter-sheet-kicker">Account</p>
      <p className="text-sm font-semibold text-neutral-900">{customerName || "Accounts Payable"}</p>
      <p className="mt-3 text-[13px] leading-relaxed text-neutral-800">{greeting || "Dear Accounts Payable,"}</p>
      {paragraphs.map(function (para, index) {
        return (
          <p key={index} className="mt-2 text-[13px] leading-relaxed text-neutral-800">
            {para}
          </p>
        );
      })}

      <p className="letter-sheet-kicker mt-5">Open invoices</p>
      <table className="letter-sheet-table">
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Invoice date</th>
            <th>Due date</th>
            <th className="text-right">Days PD</th>
            <th className="text-right">Balance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(function (row) {
            return (
              <tr key={row.invoiceId}>
                <td>{row.invoiceId}</td>
                <td>{row.invoiceDate || "—"}</td>
                <td>{row.dueDate || "—"}</td>
                <td className="text-right">{row.daysPastDue == null ? "—" : row.daysPastDue}</td>
                <td className="text-right">{money(Number(row.balance) || 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="letter-sheet-total">
        <span>Amount due now · {rows.length} invoice{rows.length === 1 ? "" : "s"}</span>
        <strong>{money(total)}</strong>
      </div>

      <div className="letter-sheet-box">
        <p className="letter-sheet-kicker">Due / promise</p>
        <p>Oldest due date shown with days past due. Promise-to-pay prints when an open or broken PTP is on file.</p>
      </div>
      <div className="letter-sheet-cta">
        <p>Please remit {money(total)}</p>
        <p>Pay upon receipt. Reference the invoice numbers above on your remittance.</p>
      </div>
      <p className="mt-4 whitespace-pre-line text-[13px] leading-relaxed text-neutral-800">
        {closing || "Sincerely,\nCollections"}
      </p>
      <footer className="letter-sheet-foot">Print pack · not emailed · letterhead + customer logo · B&amp;W safe</footer>
    </div>
  );
}
