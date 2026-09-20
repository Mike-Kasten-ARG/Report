"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import ContactCreateSheet from "../../components/crm/ContactCreateSheet";
import ContactDetailDrawer from "../../components/crm/ContactDetailDrawer";
import ContactHygieneCells from "../../components/crm/ContactHygieneCells";
import ContactNameWithAccount from "../../components/crm/ContactNameWithAccount";
import ContactsEmptyState from "../../components/crm/ContactsEmptyState";
import { CrmTrust } from "../../components/crm/CrmTrust";
import CrmListPending from "../../components/crm/CrmListPending";
import { CRM_CONTACT_TYPES, parseContactType } from "../../lib/crm/contactHygiene";
import { contactsEmptyView, hasContactListFilters } from "../../lib/crm/contactsEmpty";
import CrmNearMeControl from "../../components/crm/CrmNearMeControl";
import { fetchCrmContact, fetchCrmContacts } from "../../lib/crm/contactsClient";
import type { CrmContact } from "../../lib/crm/contacts";
import { formatMiles } from "../../lib/crm/geo";
import { crmTelHref } from "../../lib/crm/fieldSales";
import { CRM_CONTACTS_HREF, contactAccountHref, crmAccountHref } from "../../lib/crm/routes";
import { demoCacheFlag } from "../../lib/format/dashCache";
import { displayCompanyName, displayEmail, displayPhone, displayText } from "../../lib/format/quality";
import { CRM_CONTACTS_CACHE_KIND, listCacheSuffix, readListCache, writeListCache } from "../../lib/format/listCache";
import { useNearMe } from "../../lib/crm/useNearMe";

type ContactsCachePayload = {
  contacts: CrmContact[];
  total: number;
  pageSize: number;
  truncated: boolean;
  sourceTable: string;
  sort: "name" | "near";
};

function dash(value: string): string {
  return displayText(value);
}

export default function CrmContactsClient({
  initialId,
  initialContactType,
  initialName,
  initialEmail,
  initialNteCustomerId,
}: {
  initialId?: string;
  initialContactType?: string;
  initialName?: string;
  initialEmail?: string;
  initialNteCustomerId?: string;
}) {
  const [contactType, setContactType] = useState(parseContactType(initialContactType) || "");
  const [name, setName] = useState(initialName || "");
  const [email, setEmail] = useState(initialEmail || "");
  const [applied, setApplied] = useState({
    contactType: parseContactType(initialContactType) || "",
    name: initialName || "",
    email: initialEmail || "",
  });
  const [page, setPage] = useState(1);
  const [contacts, setContacts] = useState<CrmContact[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [truncated, setTruncated] = useState(false);
  const [sourceTable, setSourceTable] = useState("public.nte_contacts");
  const [columns, setColumns] = useState<string[]>([]);
  const [contactTables, setContactTables] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [drawer, setDrawer] = useState<CrmContact | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [sort, setSort] = useState<"name" | "near">("name");
  const nearMe = useNearMe();
  const nteCustomerId = String(initialNteCustomerId || "").trim();
  const accountHref = crmAccountHref(nteCustomerId);

  useEffect(
    function () {
      let cancelled = false;
      setError(null);
      const origin = nearMe.status === "ready" && nearMe.origin ? nearMe.origin : null;
      const demoOn = demoCacheFlag();
      const suffix = listCacheSuffix([
        applied.contactType,
        applied.name,
        applied.email,
        nteCustomerId,
        page,
        origin && origin.lat,
        origin && origin.lng,
      ]);
      const cached = readListCache<ContactsCachePayload>(CRM_CONTACTS_CACHE_KIND, suffix, demoOn);
      if (cached && cached.data && Array.isArray(cached.data.contacts) && cached.data.contacts.length) {
        setContacts(cached.data.contacts);
        setTotal(cached.data.total);
        setPageSize(cached.data.pageSize || 50);
        setTruncated(!!cached.data.truncated);
        setSourceTable(cached.data.sourceTable || "public.nte_contacts");
        setSort(cached.data.sort === "near" ? "near" : "name");
        setCachedAt(cached.cachedAt);
        setFromCache(true);
        setLoading(false);
        setRefreshing(true);
      } else {
        setFromCache(false);
        setCachedAt(null);
        setLoading(true);
        setRefreshing(true);
      }
      const filters = {
        contactType: applied.contactType,
        name: applied.name,
        email: applied.email,
        nteCustomerId: nteCustomerId,
        page: page,
        pageSize: 50,
        origin: origin,
      };
      fetchCrmContacts({ ...filters, lite: true })
        .then(function (data) {
          if (cancelled) return;
          setContacts(data.contacts);
          setTotal(data.total);
          setPageSize(data.pageSize);
          setTruncated(!!data.truncated);
          setSourceTable(data.source.table);
          setSort(data.sort === "near" ? "near" : "name");
          setError(data.error || null);
          setLoading(false);
          setRefreshing(false);
          setFetchedAt(new Date().toISOString());
          if (!data.error) setFromCache(false);
          if (!data.error && data.contacts.length) {
            writeListCache(CRM_CONTACTS_CACHE_KIND, suffix, {
              contacts: data.contacts,
              total: data.total,
              pageSize: data.pageSize,
              truncated: !!data.truncated,
              sourceTable: data.source.table,
              sort: data.sort === "near" ? "near" : "name",
            }, demoOn);
          }
        })
        .catch(function (err) {
          if (cancelled) return;
          setContacts([]);
          setTotal(0);
          setError(err && err.message ? String(err.message) : "Failed to load contacts");
          setLoading(false);
          setRefreshing(false);
        });
      fetchCrmContacts({ ...filters, meta: true }).then(function (data) {
        if (cancelled || data.error) return;
        setTotal(data.total);
        setTruncated(false);
        setSourceTable(data.source.table);
        setColumns(data.source.columns);
        setContactTables(data.source.contactTables || []);
      });
      return function () {
        cancelled = true;
      };
    },
    [
      applied.contactType,
      applied.name,
      applied.email,
      nteCustomerId,
      page,
      reloadToken,
      nearMe.status === "ready" ? (nearMe.origin && nearMe.origin.lat) || 0 : 0,
      nearMe.status === "ready" ? (nearMe.origin && nearMe.origin.lng) || 0 : 0,
    ]
  );

  useEffect(
    function () {
      const id = String(initialId || "").trim();
      if (!id) return;
      let cancelled = false;
      fetchCrmContact(id).then(function (data) {
        if (cancelled || !data.contact) return;
        setDrawer(data.contact);
      });
      return function () {
        cancelled = true;
      };
    },
    [initialId]
  );

  const pageCount = useMemo(
    function () {
      return Math.max(1, Math.ceil((total || 0) / (pageSize || 50)));
    },
    [total, pageSize]
  );

  function applyFilters() {
    setPage(1);
    setContacts([]);
    setApplied({ contactType: contactType, name: name, email: email });
  }

  function clearFilters() {
    setContactType("");
    setName("");
    setEmail("");
    setPage(1);
    setContacts([]);
    setApplied({ contactType: "", name: "", email: "" });
  }

  function openContact(contact: CrmContact) {
    setDrawer(contact);
    const url = new URL(window.location.href);
    url.searchParams.set("id", contact.id);
    window.history.replaceState(null, "", url.pathname + url.search);
  }

  function closeDrawer() {
    setDrawer(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("id");
    window.history.replaceState(null, "", url.pathname + url.search);
  }

  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  const filtersOn = hasContactListFilters(applied);
  const countLabel = truncated ? total.toLocaleString("en-US") + "+" : total.toLocaleString("en-US");
  const emptyView =
    !loading && (error || !contacts.length)
      ? contactsEmptyView({
          error: error,
          nteCustomerId: nteCustomerId,
          contactType: applied.contactType,
          name: applied.name,
          email: applied.email,
        })
      : null;

  return (
    <div>
      <div className="mb-5 flex items-center justify-end">
        <ContactCreateSheet
          initialNteCustomerId={nteCustomerId}
          onCreated={function (contact) {
            setContacts(function (rows) {
              const next = [contact];
              for (let i = 0; i < rows.length; i++) {
                if (rows[i].id !== contact.id) next.push(rows[i]);
              }
              return next;
            });
            setTotal(function (n) {
              return n + 1;
            });
            openContact(contact);
          }}
        />
      </div>
      <form
        className="mb-5 grid gap-3 md:grid-cols-2 lg:grid-cols-4"
        onSubmit={function (event) {
          event.preventDefault();
          applyFilters();
        }}
      >
        <label>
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
            <option value="">All</option>
            {CRM_CONTACT_TYPES.map(function (type) {
              return (
                <option key={type} value={type}>
                  {type}
                </option>
              );
            })}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Name</span>
          <input
            className="ui-input"
            value={name}
            onChange={function (event) {
              setName(event.target.value);
            }}
            placeholder="First, last, or full name"
          />
        </label>
        <label>
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Email</span>
          <input
            className="ui-input"
            value={email}
            onChange={function (event) {
              setEmail(event.target.value);
            }}
            placeholder="name@company.com"
          />
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" className="ui-btn-primary w-full">
            Filter
          </button>
          {filtersOn ? (
            <button type="button" className="ui-btn px-3" onClick={clearFilters}>
              Clear
            </button>
          ) : null}
        </div>
      </form>
      <div className="mb-5">
        <CrmNearMeControl
          status={nearMe.status}
          message={nearMe.message}
          onNearMe={function () {
            setPage(1);
            nearMe.request();
          }}
          onClear={function () {
            setPage(1);
            nearMe.clear();
          }}
        />
      </div>

      <CrmTrust
        asOf={fetchedAt || cachedAt}
        cachedAt={cachedAt}
        fetchedAt={fetchedAt}
        fromCache={fromCache}
        loading={loading && !contacts.length}
        refreshing={refreshing}
        extra="Contacts from public.nte_contacts"
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Contacts</p>
          <p className="mt-1 text-lg font-semibold text-white">{loading && !total ? "—" : countLabel}</p>
        </div>
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Source</p>
          <p className="mt-1 truncate text-sm font-medium text-white">{sourceTable}</p>
        </div>
        <div className="ui-card col-span-2 px-4 py-3 lg:col-span-1">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">CRM_DATABASE_URL</p>
          <p className="mt-1 text-sm text-m-text-muted">
            {emptyView &&
            (emptyView.kind === "missing_url" || emptyView.kind === "wrong_database")
              ? "Not connected"
              : "public.nte_contacts · Ask Mike CRM"}
          </p>
        </div>
      </div>

      {nteCustomerId ? (
        <p className="mb-4 rounded-lg border border-m-border bg-m-card/50 px-3 py-2 text-sm text-m-text-muted">
          Showing contacts for account{" "}
          {accountHref ? (
            <Link href={accountHref} className="text-white hover:text-m-accent hover:underline">
              {nteCustomerId}
            </Link>
          ) : (
            <span className="text-white">{nteCustomerId}</span>
          )}
          .{" "}
          <Link href={CRM_CONTACTS_HREF} className="text-white hover:text-m-accent hover:underline">
            View all contacts
          </Link>
        </p>
      ) : null}

      {loading && !contacts.length ? <CrmListPending label="Reading the books…" /> : null}
      {!loading && emptyView ? (
        <ContactsEmptyState
          view={emptyView}
          nteCustomerId={nteCustomerId}
          onClearFilters={filtersOn ? clearFilters : undefined}
          onRetry={function () {
            setReloadToken(reloadToken + 1);
          }}
        />
      ) : null}

      {contacts.length ? (
        <div className="ui-card overflow-hidden" aria-busy={loading}>
          <div className="overflow-x-auto table-scroll">
            <table className={"w-full text-sm " + (sort === "near" ? "min-w-[70rem]" : "min-w-[64rem]")}>
              <thead>
                <tr className="border-b border-m-border text-left text-[11px] uppercase tracking-wide text-m-text-muted">
                  <th className="min-w-[16rem] px-4 py-3">Name</th>
                  {sort === "near" ? <th className="px-4 py-3">Distance</th> : null}
                  <th className="px-4 py-3">Party type</th>
                  <th className="px-4 py-3">Contact type</th>
                  <th className="px-4 py-3">Primary</th>
                  <th className="px-4 py-3">Mass mail</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Account</th>
                </tr>
              </thead>
              <tbody>
                {contacts.map(function (contact) {
                  const href = contactAccountHref(contact);
                  return (
                    <tr
                      key={contact.id}
                      tabIndex={0}
                      role="button"
                      className="cursor-pointer border-b border-m-border/50 hover:bg-m-dark/40 focus:bg-m-dark/40 focus:outline-none"
                      onClick={function () {
                        openContact(contact);
                      }}
                      onKeyDown={function (event) {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openContact(contact);
                        }
                      }}
                    >
                      <td className="px-4 py-3">
                        <ContactNameWithAccount contact={contact} />
                        {sort === "near" && contact.geoLabel ? (
                          <p className="mt-0.5 text-xs text-m-text-muted">{contact.geoLabel}</p>
                        ) : null}
                      </td>
                      {sort === "near" ? (
                        <td className="px-4 py-3 text-m-text-muted">{formatMiles(contact.distanceMiles) || "—"}</td>
                      ) : null}
                      <td className="px-4 py-3 text-m-text-muted">{dash(contact.partyType)}</td>
                      <ContactHygieneCells contact={contact} />
                      <td className="px-4 py-3 text-m-text-muted">{displayEmail(contact.email)}</td>
                      <td className="px-4 py-3 text-m-text-muted">
                        {crmTelHref(contact.phone) ? (
                          <a
                            href={crmTelHref(contact.phone)}
                            className="text-white hover:text-m-accent hover:underline"
                            onClick={function (event) {
                              event.stopPropagation();
                            }}
                          >
                            {displayPhone(contact.phone)}
                          </a>
                        ) : (
                          displayPhone(contact.phone)
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {href && contact.nteCustomerId ? (
                          <Link
                            href={href}
                            className="text-white hover:text-m-accent hover:underline"
                            onClick={function (event) {
                              event.stopPropagation();
                            }}
                          >
                            {displayCompanyName(contact.accountName, { empty: "" }) || contact.nteCustomerId}
                          </Link>
                        ) : (
                          <span className="text-m-text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-m-border px-4 py-3 text-sm text-m-text-muted">
            <p>
              {from.toLocaleString("en-US")}–{to.toLocaleString("en-US")} of {countLabel}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className="ui-btn px-3"
                disabled={page <= 1}
                onClick={function () {
                  setPage(page - 1);
                }}
              >
                Previous
              </button>
              <button
                type="button"
                className="ui-btn px-3"
                disabled={page >= pageCount}
                onClick={function () {
                  setPage(page + 1);
                }}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {contactTables.length || columns.length ? (
        <div className="mt-6 space-y-1 text-xs text-m-text-muted">
          {contactTables.length ? (
            <p>
              public %contact% tables: <span className="text-white/80">{contactTables.join(", ")}</span>
            </p>
          ) : null}
          {columns.length ? (
            <p>
              Schema columns: <span className="text-white/80">{columns.join(", ")}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      <ContactDetailDrawer
        contact={drawer}
        onClose={closeDrawer}
        onSaved={function (next) {
          setDrawer(next);
          setContacts(function (rows) {
            return rows.map(function (row) {
              return row.id === next.id ? next : row;
            });
          });
        }}
      />
    </div>
  );
}
