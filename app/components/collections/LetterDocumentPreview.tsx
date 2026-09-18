"use client";

import {
  LETTER_BRAND,
  formatDaysPastDue,
  formatLetterDate,
  formatLetterMoney,
  letterSenderName,
} from "../../lib/collections/letterFormat";
import { fillLetterText } from "../../lib/collections/letterTypes";

const SAMPLE = {
  invoiceId: "INV-1042",
  customerName: "Acme Electric",
  invoiceDate: "August 1, 2026",
  dueDate: "September 1, 2026",
  balance: "$1,250.50",
  daysPastDue: "15",
};

export type LetterPreviewDraft = {
  name?: string;
  subject?: string;
  greeting?: string;
  body?: string;
  closing?: string;
};

export default function LetterDocumentPreview(opts: {
  senderName?: string | null;
  logoUrl?: string | null;
  tenantName?: string | null;
  draft?: LetterPreviewDraft | null;
  compact?: boolean;
}) {
  const sender = letterSenderName(opts.senderName, opts.tenantName);
  const draft = opts.draft || {};
  const typeName = String(draft.name || "Collections letter");
  const subject = fillLetterText(draft.subject || "Collections letter — Invoice {invoiceId}", SAMPLE);
  const greeting = draft.greeting || "Dear Accounts Payable,";
  const body = String(draft.body || "Letter body from Letter Type Master prints here.")
    .replace(/\r\n/g, "\n")
    .trim();
  const paragraphs = body
    ? body.split(/\n\s*\n/).map(function (p) {
        return fillLetterText(p.replace(/\n/g, " ").trim(), SAMPLE);
      })
    : [];
  const closing = String(draft.closing || "Sincerely,\nCollections").split("\n");

  return (
    <div className={"letter-sheet" + (opts.compact ? " letter-sheet-compact" : "")} data-letter-preview="print-pack">
      <div className="letter-sheet-accent" aria-hidden="true" />
      <header className="letter-sheet-header">
        <div className="letter-sheet-brand">
          {opts.logoUrl ? (
            <img src={opts.logoUrl} alt="" className="letter-sheet-logo" />
          ) : (
            <p className="letter-sheet-logo-slot">Company logo</p>
          )}
          <div>
            <p className="letter-sheet-sender">{sender}</p>
            <p className="letter-sheet-kicker">Collections correspondence</p>
          </div>
        </div>
        <p className="letter-sheet-date">{formatLetterDate("2026-09-18")}</p>
      </header>

      <p className="letter-sheet-ref">
        Invoice {SAMPLE.invoiceId}
        <span>Account C1</span>
      </p>

      <p className="letter-sheet-label">To</p>
      <p className="letter-sheet-customer">{SAMPLE.customerName}</p>
      <p className="letter-sheet-meta">Customer # C1 · 100 Main · Branch DAL</p>

      <p className="letter-sheet-type">{typeName}</p>
      <p className="letter-sheet-re">RE: {subject}</p>
      <p className="letter-sheet-greeting">{greeting}</p>

      {opts.compact ? (
        <p className="letter-sheet-body">Sender and logo print on every page of the PDF pack.</p>
      ) : (
        paragraphs.slice(0, 3).map(function (para, i) {
          return (
            <p key={i} className="letter-sheet-body">
              {para}
            </p>
          );
        })
      )}

      <table className="letter-sheet-table">
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Date</th>
            <th>Due</th>
            <th>Past due</th>
            <th>Balance</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Invoice {SAMPLE.invoiceId}</td>
            <td>{SAMPLE.invoiceDate}</td>
            <td>{SAMPLE.dueDate}</td>
            <td>{formatDaysPastDue(15)}</td>
            <td>{SAMPLE.balance}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4}>Amount due</td>
            <td>{formatLetterMoney(1250.5)}</td>
          </tr>
        </tfoot>
      </table>

      <div className="letter-sheet-cta">
        <p className="letter-sheet-label">Please remit</p>
        <p>
          {SAMPLE.balance} to {sender} upon receipt of this letter.
        </p>
      </div>

      {!opts.compact
        ? closing.map(function (line, i) {
            return (
              <p key={i} className={i === 0 ? "letter-sheet-closing" : "letter-sheet-sign"}>
                {line}
              </p>
            );
          })
        : null}

      <footer className="letter-sheet-footer">
        {LETTER_BRAND} · Print pack · not emailed
      </footer>
    </div>
  );
}
