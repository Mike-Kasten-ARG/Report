"use client";

import { useEffect, useState, type FormEvent } from "react";
import { fetchCrmAccounts } from "../../lib/crm/accountsClient";
import { CRM_CONTACT_TYPES } from "../../lib/crm/contactHygiene";
import { createCrmContact } from "../../lib/crm/contactsClient";
import type { CrmContact } from "../../lib/crm/contacts";
import { crmDisplayLabel, crmUserFacingError } from "../../lib/crm/userFacing";

type AccountChoice = { nteCustomerId: string; name: string };

/**
 * + Contact create sheet. Mirrors CRM create-button + overlay-sheet language
 * (ui-btn-primary, right-hand sheet) used by Opportunities create / Contacts drawer.
 * Does not own Accounts Create Prospect.
 */
export default function ContactCreateSheet({
  initialNteCustomerId,
  onCreated,
}: {
  initialNteCustomerId?: string;
  onCreated: (contact: CrmContact) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [title, setTitle] = useState("");
  const [contactType, setContactType] = useState("");
  const [accountQ, setAccountQ] = useState("");
  const [nteCustomerId, setNteCustomerId] = useState(String(initialNteCustomerId || "").trim());
  const [accountLabel, setAccountLabel] = useState("");
  const [accounts, setAccounts] = useState<AccountChoice[]>([]);
  const [primary, setPrimary] = useState("");
  const [dontSend, setDontSend] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    function () {
      setNteCustomerId(String(initialNteCustomerId || "").trim());
    },
    [initialNteCustomerId]
  );

  useEffect(
    function () {
      if (!open) return;
      let cancelled = false;
      fetchCrmAccounts({ q: accountQ, lite: true }).then(function (data) {
        if (cancelled) return;
        const next: AccountChoice[] = [];
        for (let i = 0; i < data.accounts.length; i++) {
          const row = data.accounts[i];
          next.push({ nteCustomerId: row.nteCustomerId, name: crmDisplayLabel(row.name, row.nteCustomerId, "Account") });
        }
        setAccounts(next);
        if (nteCustomerId && !accountLabel) {
          for (let i = 0; i < next.length; i++) {
            if (next[i].nteCustomerId === nteCustomerId) {
              setAccountLabel(next[i].name);
              break;
            }
          }
        }
      });
      return function () {
        cancelled = true;
      };
    },
    [open, accountQ]
  );

  function reset() {
    setName("");
    setEmail("");
    setPhone("");
    setTitle("");
    setContactType("");
    setAccountQ("");
    setNteCustomerId(String(initialNteCustomerId || "").trim());
    setAccountLabel("");
    setPrimary("");
    setDontSend(false);
    setError("");
  }

  function close() {
    setOpen(false);
    setBusy(false);
    setError("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await createCrmContact({
      name: name,
      email: email,
      phone: phone,
      title: title,
      contactType: contactType || null,
      nteCustomerId: nteCustomerId,
      isPrimaryEmail: primary === "true" ? true : primary === "false" ? false : null,
      dontSendMassMail: dontSend,
    });
    setBusy(false);
    if (!result.contact) {
      setError(crmUserFacingError(result.error || "Failed to create contact"));
      return;
    }
    reset();
    setOpen(false);
    onCreated(result.contact);
  }

  return (
    <>
      <button
        type="button"
        className="ui-btn-primary px-4"
        onClick={function () {
          setOpen(true);
        }}
      >
        + Contact
      </button>
      {open ? (
        <div className="fixed inset-0 z-[70] flex justify-end">
          <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close create contact" onClick={close} />
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="crm-contact-create-title"
            className="relative z-[71] flex h-full w-full max-w-md flex-col border-l border-m-border bg-m-sidebar shadow-2xl"
          >
            <form onSubmit={onSubmit} className="flex h-full min-h-0 flex-col">
              <div className="flex items-start justify-between gap-3 border-b border-m-border px-4 py-4">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wide text-m-text-muted">New contact</p>
                  <h2 id="crm-contact-create-title" className="mt-1 text-lg font-semibold text-white">
                    + Contact
                  </h2>
                </div>
                <button type="button" className="ui-btn px-3 text-sm" onClick={close}>
                  Cancel
                </button>
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
                    Name
                  </span>
                  <input
                    className="ui-input"
                    required
                    value={name}
                    onChange={function (event) {
                      setName(event.target.value);
                    }}
                    placeholder="Jane Doe"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
                    Email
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
                    Phone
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
                    Title
                  </span>
                  <input
                    className="ui-input"
                    value={title}
                    onChange={function (event) {
                      setTitle(event.target.value);
                    }}
                  />
                </label>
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
                <div>
                  <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
                    Account
                  </span>
                  {nteCustomerId ? (
                    <p className="mb-2 text-sm text-white">
                      {crmDisplayLabel(accountLabel, "", "Selected account")}{" "}
                      <button
                        type="button"
                        className="text-xs text-m-text-muted hover:text-white"
                        onClick={function () {
                          setNteCustomerId("");
                          setAccountLabel("");
                        }}
                      >
                        Clear
                      </button>
                    </p>
                  ) : null}
                  <input
                    className="ui-input"
                    value={accountQ}
                    onChange={function (event) {
                      setAccountQ(event.target.value);
                    }}
                    placeholder="Search accounts"
                  />
                  <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-m-border">
                    {accounts.length ? (
                      accounts.slice(0, 20).map(function (account) {
                        return (
                          <button
                            key={account.nteCustomerId}
                            type="button"
                            className="block w-full truncate px-3 py-2 text-left text-sm text-white hover:bg-m-dark/40"
                            onClick={function () {
                              setNteCustomerId(account.nteCustomerId);
                              setAccountLabel(account.name);
                              setAccountQ("");
                            }}
                          >
                            {account.name}
                          </button>
                        );
                      })
                    ) : (
                      <p className="px-3 py-2 text-sm text-m-text-muted">No matching accounts</p>
                    )}
                  </div>
                </div>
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
                {error ? (
                  <p className="text-sm text-red-400" role="alert">
                    {error}
                  </p>
                ) : null}
              </div>
              <div className="border-t border-m-border px-4 py-4">
                <button type="submit" className="ui-btn-primary w-full" disabled={busy}>
                  {busy ? "Creating…" : "Create contact"}
                </button>
              </div>
            </form>
          </aside>
        </div>
      ) : null}
    </>
  );
}
