"use client";

import { useEffect, useState } from "react";
import { patchCrmContact } from "../../lib/crm/contactsClient";
import type { CrmContact } from "../../lib/crm/contacts";
import { crmUserFacingError } from "../../lib/crm/userFacing";

function sourceNote(source?: string) {
  return source === "override" ? "Saved in CRM" : "";
}

/**
 * Drawer editor for email, phone, and job title.
 * PATCH /api/crm/contacts/:id writes app-owned overrides (not warehouse columns).
 */
export default function ContactProfileEditor({
  contact,
  onSaved,
}: {
  contact: CrmContact;
  onSaved: (contact: CrmContact) => void;
}) {
  const [email, setEmail] = useState(contact.email || "");
  const [phone, setPhone] = useState(contact.phone || "");
  const [title, setTitle] = useState(contact.title || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    function () {
      setEmail(contact.email || "");
      setPhone(contact.phone || "");
      setTitle(contact.title || "");
      setError("");
    },
    [contact.id, contact.email, contact.phone, contact.title]
  );

  const dirty =
    email.trim() !== (contact.email || "").trim() ||
    phone.trim() !== (contact.phone || "").trim() ||
    title.trim() !== (contact.title || "").trim();

  async function save() {
    if (!dirty) return;
    setSaving(true);
    setError("");
    const patch: { email?: string; phone?: string; title?: string } = {};
    if (email.trim() !== (contact.email || "").trim()) patch.email = email.trim();
    if (phone.trim() !== (contact.phone || "").trim()) patch.phone = phone.trim();
    if (title.trim() !== (contact.title || "").trim()) patch.title = title.trim();
    const result = await patchCrmContact(contact.id, patch);
    setSaving(false);
    if (!result.contact) {
      setError(crmUserFacingError(result.error || "Failed to update contact"));
      return;
    }
    onSaved(result.contact);
  }

  return (
    <div className="ui-card space-y-3 px-3 py-3">
      <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Contact details</p>
      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
          Email{sourceNote(contact.emailSource) ? " · " + sourceNote(contact.emailSource) : ""}
        </span>
        <input
          className="ui-input"
          type="email"
          value={email}
          onChange={function (event) {
            setEmail(event.target.value);
          }}
          placeholder="name@company.com"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
          Phone{sourceNote(contact.phoneSource) ? " · " + sourceNote(contact.phoneSource) : ""}
        </span>
        <input
          className="ui-input"
          value={phone}
          onChange={function (event) {
            setPhone(event.target.value);
          }}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
          Job title{sourceNote(contact.titleSource) ? " · " + sourceNote(contact.titleSource) : ""}
        </span>
        <input
          className="ui-input"
          value={title}
          onChange={function (event) {
            setTitle(event.target.value);
          }}
        />
      </label>
      {error ? <p className="text-sm text-red-400">{crmUserFacingError(error)}</p> : null}
      <button type="button" className="ui-btn-primary w-full" disabled={saving || !dirty} onClick={save}>
        {saving ? "Saving…" : "Save details"}
      </button>
    </div>
  );
}
