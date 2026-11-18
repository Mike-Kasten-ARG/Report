"use client";

import { useEffect, useState } from "react";
import { CRM_CONTACT_TYPES } from "../../lib/crm/contactHygiene";
import { patchCrmContact } from "../../lib/crm/contactsClient";
import type { CrmContact } from "../../lib/crm/contacts";
import { crmUserFacingError } from "../../lib/crm/userFacing";

/**
 * Small B3 hook for Coder 4's Contacts drawer. Does not own /crm/contacts.
 * PATCH /api/crm/contacts/:id with contactType, isPrimaryEmail, dontSendMassMail.
 */
export default function ContactHygieneEditor({
  contact,
  onSaved,
}: {
  contact: CrmContact;
  onSaved: (contact: CrmContact) => void;
}) {
  const [contactType, setContactType] = useState(contact.contactType || "");
  const [primary, setPrimary] = useState(
    contact.isPrimaryEmail === true ? "true" : contact.isPrimaryEmail === false ? "false" : ""
  );
  const [dontSend, setDontSend] = useState(!!contact.dontSendMassMail);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    function () {
      setContactType(contact.contactType || "");
      setPrimary(contact.isPrimaryEmail === true ? "true" : contact.isPrimaryEmail === false ? "false" : "");
      setDontSend(!!contact.dontSendMassMail);
      setError("");
    },
    [contact.id, contact.contactType, contact.isPrimaryEmail, contact.dontSendMassMail]
  );

  async function save() {
    setSaving(true);
    setError("");
    const result = await patchCrmContact(contact.id, {
      contactType: contactType ? (contactType as (typeof CRM_CONTACT_TYPES)[number]) : null,
      isPrimaryEmail: primary === "true" ? true : primary === "false" ? false : null,
      dontSendMassMail: dontSend,
    });
    setSaving(false);
    if (!result.contact) {
      setError(crmUserFacingError(result.error || "Failed to update contact"));
      return;
    }
    onSaved(result.contact);
  }

  return (
    <div className="ui-card space-y-3 px-3 py-3">
      <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Email hygiene</p>
      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
          Contact type
        </span>
        <select
          className="ui-input"
          value={contactType}
          onChange={function (event) {
            setContactType(event.target.value);
          }}
        >
          <option value="">Unset</option>
          {CRM_CONTACT_TYPES.map(function (type) {
            return (
              <option key={type} value={type}>
                {type}
              </option>
            );
          })}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
          Primary email
        </span>
        <select
          className="ui-input"
          value={primary}
          onChange={function (event) {
            setPrimary(event.target.value);
          }}
        >
          <option value="">Unset</option>
          <option value="true">Primary</option>
          <option value="false">Not primary</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm text-white">
        <input
          type="checkbox"
          checked={dontSend}
          onChange={function (event) {
            setDontSend(event.target.checked);
          }}
        />
        Don&apos;t send mass mail
      </label>
      {error ? <p className="text-sm text-red-400">{crmUserFacingError(error)}</p> : null}
      <button type="button" className="ui-btn-primary w-full" disabled={saving} onClick={save}>
        {saving ? "Saving…" : "Save hygiene"}
      </button>
    </div>
  );
}
