"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import Customer360Link from "../Customer360Link";
import type { CrmContact } from "../../lib/crm/contacts";
import { contactAccountHref } from "../../lib/crm/routes";
import { displayText } from "../../lib/format/quality";
import ContactActivitySlot from "./ContactActivitySlot";
import ContactHygieneEditor from "./ContactHygieneEditor";
import ContactNameWithAccount from "./ContactNameWithAccount";
import ContactProfileEditor from "./ContactProfileEditor";
import CrmCallButton from "./CrmCallButton";
import CrmVisitOutcomeSlot from "./CrmVisitOutcomeSlot";
import CrmVoiceNoteSlot from "./CrmVoiceNoteSlot";

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="ui-card px-3 py-2">
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm text-white">{displayText(value)}</dd>
    </div>
  );
}

export default function ContactDetailDrawer({
  contact,
  onClose,
  onSaved,
}: {
  contact: CrmContact | null;
  onClose: () => void;
  onSaved?: (contact: CrmContact) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(
    function () {
      if (!contact) return;
      const timer = window.setTimeout(function () {
        if (closeRef.current) closeRef.current.focus();
      }, 0);
      function onKey(event: KeyboardEvent) {
        if (event.key === "Escape") onClose();
      }
      document.addEventListener("keydown", onKey);
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return function () {
        window.clearTimeout(timer);
        document.removeEventListener("keydown", onKey);
        document.body.style.overflow = prev;
      };
    },
    [contact, onClose]
  );

  if (!contact) return null;

  const accountHref = contactAccountHref(contact);
  const extras = Object.keys(contact.fields)
    .filter(function (key) {
      const used = [
        "party_type",
        "partyType",
        "contact_type",
        "contactType",
        "is_primary_email",
        "isPrimaryEmail",
        "dont_send_mass_mail",
        "dontSendMassMail",
        "name",
        "first_name",
        "last_name",
        "email",
        "phone",
        "title",
        "nte_customer_id",
        "inform_customer_id",
        "account_name",
        "accountName",
      ];
      return used.indexOf(key) === -1 && used.indexOf(key.toLowerCase()) === -1;
    })
    .slice(0, 24);

  return (
    <div className="fixed inset-0 z-[70] flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close contact drawer" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="crm-contact-drawer-title"
        className="relative z-[71] flex h-full w-full max-w-md flex-col border-l border-m-border bg-m-sidebar shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-m-border px-4 py-4">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Contact</p>
            <ContactNameWithAccount contact={contact} heading />
            <p className="truncate text-xs text-m-text-muted">
              {[contact.contactType, contact.partyType].filter(Boolean).join(" · ") || contact.id}
            </p>
          </div>
          <button ref={closeRef} type="button" className="ui-btn px-3 text-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="flex flex-wrap gap-2 border-b border-m-border px-4 py-3">
          <CrmCallButton phone={contact.phone} />
          <CrmVoiceNoteSlot
            accountId={contact.nteCustomerId}
            accountName={contact.accountName || contact.name}
          />
          <CrmVisitOutcomeSlot
            accountId={contact.nteCustomerId}
            accountName={contact.accountName || contact.name}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <dl className="grid grid-cols-1 gap-3 text-sm">
            <ContactProfileEditor
              contact={contact}
              onSaved={function (next) {
                if (onSaved) onSaved(next);
              }}
            />
            <ContactHygieneEditor
              contact={contact}
              onSaved={function (next) {
                if (onSaved) onSaved(next);
              }}
            />
            <Field label="Party type" value={contact.partyType} />
            <Field label="Name" value={contact.name} />
            <Field label="First name" value={contact.firstName} />
            <Field label="Last name" value={contact.lastName} />
            <div className="ui-card px-3 py-2">
              <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Account</dt>
              <dd className="mt-1 text-sm">
                {accountHref ? (
                  <Link href={accountHref} className="font-medium text-white hover:text-m-accent hover:underline">
                    {contact.accountName || contact.nteCustomerId}
                  </Link>
                ) : (
                  <span className="text-m-text-muted">No linked account</span>
                )}
              </dd>
            </div>
            {contact.informCustomerId ? (
              <div className="ui-card px-3 py-2">
                <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Customer 360</dt>
                <dd className="mt-1 text-sm">
                  <Customer360Link customer={contact.informCustomerId}>{contact.informCustomerId}</Customer360Link>
                </dd>
              </div>
            ) : null}
            {extras.map(function (key) {
              return <Field key={key} label={key} value={contact.fields[key]} />;
            })}
          </dl>
          <ContactActivitySlot
            contactId={contact.id}
            contactName={contact.name}
            nteCustomerId={contact.nteCustomerId}
          />
        </div>
      </aside>
    </div>
  );
}
