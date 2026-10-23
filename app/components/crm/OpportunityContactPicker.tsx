"use client";

import { useEffect, useState } from "react";
import {
  CRM_OPPORTUNITY_CONTACT_PAGE_SIZE,
  opportunityContactLabel,
  opportunityContactMatchesQuery,
  opportunityContactOnAccount,
  type OpportunityContactChoice,
} from "../../lib/crm/accountOpportunities";
import { fetchCrmContact, fetchCrmContacts } from "../../lib/crm/contactsClient";
import { crmDisplayLabel } from "../../lib/crm/userFacing";

export default function OpportunityContactPicker({
  nteCustomerId,
  contactId,
  contactLabel,
  onChange,
}: {
  nteCustomerId: string;
  contactId: string;
  contactLabel?: string;
  onChange: (next: { contactId: string; contactLabel: string; contactAccountId: string }) => void;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [hits, setHits] = useState<OpportunityContactChoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState(String(contactLabel || ""));

  useEffect(
    function () {
      setSelectedLabel(String(contactLabel || ""));
    },
    [contactLabel]
  );

  useEffect(
    function () {
      const handle = setTimeout(function () {
        setDebounced(query.trim());
      }, 200);
      return function () {
        clearTimeout(handle);
      };
    },
    [query]
  );

  useEffect(
    function () {
      if (!contactId || selectedLabel) return;
      let cancelled = false;
      fetchCrmContact(contactId).then(function (data) {
        if (cancelled || !data.contact) return;
        if (!opportunityContactOnAccount(data.contact, nteCustomerId)) return;
        setSelectedLabel(opportunityContactLabel(data.contact));
      });
      return function () {
        cancelled = true;
      };
    },
    [contactId, nteCustomerId, selectedLabel]
  );

  useEffect(
    function () {
      if (!nteCustomerId) {
        setHits([]);
        setLoading(false);
        return;
      }
      let cancelled = false;
      setLoading(true);
      fetchCrmContacts({
        nteCustomerId: nteCustomerId,
        q: debounced,
        lite: true,
        pageSize: CRM_OPPORTUNITY_CONTACT_PAGE_SIZE,
      }).then(function (data) {
        if (cancelled) return;
        const next: OpportunityContactChoice[] = [];
        for (let i = 0; i < data.contacts.length; i++) {
          const row = data.contacts[i];
          if (!opportunityContactOnAccount(row, nteCustomerId)) continue;
          if (!opportunityContactMatchesQuery(row, debounced)) continue;
          next.push({
            id: row.id,
            name: row.name,
            email: row.email,
            title: row.title,
            nteCustomerId: row.nteCustomerId,
          });
        }
        setHits(next);
        setLoading(false);
      });
      return function () {
        cancelled = true;
      };
    },
    [nteCustomerId, debounced]
  );

  function pick(contact: OpportunityContactChoice) {
    const label = opportunityContactLabel(contact);
    setSelectedLabel(label);
    setQuery("");
    onChange({
      contactId: contact.id,
      contactLabel: label,
      contactAccountId: contact.nteCustomerId || nteCustomerId,
    });
  }

  function clear() {
    setSelectedLabel("");
    setQuery("");
    onChange({ contactId: "", contactLabel: "", contactAccountId: "" });
  }

  return (
    <div data-crm-slot="opportunity-contact-picker">
      <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Contact</span>
      {!nteCustomerId ? (
        <p className="text-sm text-m-text-muted">Select an account to search its contacts.</p>
      ) : (
        <>
          {contactId ? (
            <p className="mb-2 text-sm text-white">
              {crmDisplayLabel(selectedLabel, "", "Selected contact")}{" "}
              <button type="button" className="text-xs text-m-text-muted hover:text-white" onClick={clear}>
                Clear
              </button>
            </p>
          ) : null}
          <input
            className="ui-input"
            value={query}
            onChange={function (event) {
              setQuery(event.target.value);
            }}
            placeholder="Search account contacts"
            autoComplete="off"
            autoCapitalize="off"
            enterKeyHint="search"
          />
          <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-m-border">
            <button
              type="button"
              className="block w-full truncate px-3 py-2 text-left text-sm text-m-text-muted hover:bg-m-dark/40 hover:text-white"
              onClick={clear}
            >
              No contact
            </button>
            {hits.length ? (
              hits.map(function (contact) {
                const active = contact.id === contactId;
                return (
                  <button
                    key={contact.id}
                    type="button"
                    className={
                      "block w-full truncate px-3 py-2 text-left text-sm hover:bg-m-dark/40 " +
                      (active ? "bg-m-dark/40 text-white" : "text-white")
                    }
                    onClick={function () {
                      pick(contact);
                    }}
                  >
                    <span className="block truncate">{crmDisplayLabel(contact.name, contact.email, "Contact")}</span>
                    {contact.email || contact.title ? (
                      <span className="block truncate text-xs text-m-text-muted">
                        {[contact.title, contact.email].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </button>
                );
              })
            ) : (
              <p className="px-3 py-2 text-sm text-m-text-muted">
                {loading
                  ? "Loading contacts…"
                  : debounced
                    ? "No matching contacts on this account"
                    : "No contacts on this account"}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
