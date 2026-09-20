"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import { UiError } from "../../components/UiStates";
import { CRM_ACTIVITY_HREF } from "../../lib/crm/nav";

type Connection = {
  provider: "google" | "microsoft";
  email: string;
  lastSyncAt: string;
  lastError: string;
};

export default function CrmMailboxPage() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [providers, setProviders] = useState({ google: false, microsoft: false });
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState("email");
  const [subject, setSubject] = useState("");
  const [participants, setParticipants] = useState("");
  const [body, setBody] = useState("");

  function load() {
    setLoading(true);
    fetch("/api/crm/mailbox")
      .then(function (res) {
        return res.json();
      })
      .then(function (json) {
        if (json && json.error) setError(json.error);
        else {
          setConnections(json.connections || []);
          setProviders(json.providers || { google: false, microsoft: false });
        }
        setLoading(false);
      })
      .catch(function (err) {
        setError(err.message || "Failed to load mailbox");
        setLoading(false);
      });
  }

  useEffect(function () {
    load();
  }, []);

  function sync(provider: "google" | "microsoft") {
    setStatus("");
    setError("");
    fetch("/api/crm/mailbox/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: provider }),
    })
      .then(function (res) {
        return res.json();
      })
      .then(function (json) {
        if (json && json.error) setError(json.error);
        else {
          setStatus("Captured " + (json.captured || 0) + " · skipped " + (json.skipped || 0) + ".");
          load();
        }
      })
      .catch(function (err) {
        setError(err.message || "Sync failed");
      });
  }

  function capture(event: { preventDefault: () => void }) {
    event.preventDefault();
    setStatus("");
    setError("");
    fetch("/api/crm/mailbox/capture", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: kind,
        subject: subject,
        body: body,
        participants: participants.split(/[,;\s]+/).filter(Boolean),
        source: "ingest",
        sourceId: subject || String(Date.now()),
      }),
    })
      .then(function (res) {
        return res.json();
      })
      .then(function (json) {
        if (json && json.error) setError(json.error);
        else setStatus("Captured " + (json.captured || 0) + " onto accounts / opportunities.");
      })
      .catch(function (err) {
        setError(err.message || "Capture failed");
      });
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Mailbox">
        Connect Google or Outlook so emails and meetings land on the matching account or opportunity. Captured items also show on{" "}
        <Link href={CRM_ACTIVITY_HREF} className="text-m-accent hover:underline underline-offset-2">
          Activity
        </Link>
        .
      </CrmPageHeader>

      {error ? (
        <div className="mt-4">
          <UiError error={error} />
        </div>
      ) : null}
      {status ? <p className="mt-4 text-sm text-emerald-300">{status}</p> : null}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-m-border bg-m-card p-5">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Google</p>
          <p className="mt-1 text-white font-medium">Gmail + Calendar</p>
          <p className="mt-2 text-sm text-m-text-muted">
            {providers.google ? "Ready to connect." : "Ask a master to set GOOGLE_CRM_CLIENT_ID and GOOGLE_CRM_CLIENT_SECRET."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="/api/crm/mailbox/connect?provider=google" className="ui-btn-primary">
              Connect Google
            </a>
            <button type="button" className="ui-btn" onClick={function () { sync("google"); }}>
              Sync
            </button>
          </div>
        </div>
        <div className="rounded-lg border border-m-border bg-m-card p-5">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Outlook</p>
          <p className="mt-1 text-white font-medium">Mail + Calendar</p>
          <p className="mt-2 text-sm text-m-text-muted">
            {providers.microsoft
              ? "Ready to connect."
              : "Ask a master to set MICROSOFT_CRM_CLIENT_ID and MICROSOFT_CRM_CLIENT_SECRET."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="/api/crm/mailbox/connect?provider=microsoft" className="ui-btn-primary">
              Connect Outlook
            </a>
            <button type="button" className="ui-btn" onClick={function () { sync("microsoft"); }}>
              Sync
            </button>
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-lg border border-m-border bg-m-card p-5" data-testid="crm-mailbox-connections">
        <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Connected mailboxes</p>
        {loading ? <p className="mt-2 text-sm text-m-text-muted">Loading…</p> : null}
        {!loading && !connections.length ? (
          <p className="mt-2 text-sm text-m-text-muted">None connected yet. Connect, or capture a thread below.</p>
        ) : null}
        {connections.map(function (row) {
          return (
            <p key={row.provider} className="mt-2 text-sm text-white">
              {row.provider === "microsoft" ? "Outlook" : "Google"}
              {row.email ? " · " + row.email : ""}
              {row.lastSyncAt ? " · last sync " + row.lastSyncAt : ""}
              {row.lastError ? " · " + row.lastError : ""}
            </p>
          );
        })}
      </div>

      <form className="mt-6 rounded-lg border border-m-border bg-m-card p-5 space-y-3" onSubmit={capture}>
        <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Capture a thread now</p>
        <p className="text-sm text-m-text-muted">
          Paste addresses from a mail or meeting. We match contacts, then attach the account — and the open opportunity when there is only one.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm text-m-text-muted">
            Kind
            <select className="ui-input mt-1 w-full" value={kind} onChange={function (e) { setKind(e.target.value); }}>
              <option value="email">Email</option>
              <option value="meeting">Meeting</option>
            </select>
          </label>
          <label className="text-sm text-m-text-muted">
            Subject
            <input className="ui-input mt-1 w-full" value={subject} onChange={function (e) { setSubject(e.target.value); }} />
          </label>
        </div>
        <label className="block text-sm text-m-text-muted">
          Participant emails
          <input
            className="ui-input mt-1 w-full"
            value={participants}
            onChange={function (e) {
              setParticipants(e.target.value);
            }}
            placeholder="buyer@acme.com, ap@acme.com"
          />
        </label>
        <label className="block text-sm text-m-text-muted">
          Notes
          <textarea className="ui-input mt-1 w-full min-h-24" value={body} onChange={function (e) { setBody(e.target.value); }} />
        </label>
        <button type="submit" className="ui-btn-primary">
          Capture onto account / opportunity
        </button>
      </form>
    </div>
  );
}
