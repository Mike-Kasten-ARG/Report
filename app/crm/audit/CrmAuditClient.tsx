"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmListPending from "../../components/crm/CrmListPending";
import CrmUiError from "../../components/crm/CrmUiError";
import { fetchCrmAudit } from "../../lib/crm/auditClient";
import {
  CRM_AUDIT_EVENT_OPTIONS,
  crmAuditActorDisplay,
  crmAuditEmptyCopy,
  crmAuditEntityCta,
  crmAuditEventLabel,
  type CrmAuditEvent,
} from "../../lib/crm/auditModel";
import { CRM_OPPORTUNITIES_HREF } from "../../lib/crm/nav";

const PAGE_SIZE = 50;

function fmtStamp(value: string) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value || "—";
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function CrmAuditClient() {
  const [eventType, setEventType] = useState("");
  const [offset, setOffset] = useState(0);
  const [events, setEvents] = useState<CrmAuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [derived, setDerived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setError("");
      fetchCrmAudit({ eventType: eventType, limit: PAGE_SIZE, offset: offset }).then(function (data) {
        if (cancelled) return;
        setEvents(data.events);
        setTotal(data.total);
        setDerived(data.derived);
        setError(data.error || "");
        setLoading(false);
      });
      return function () {
        cancelled = true;
      };
    },
    [eventType, offset]
  );

  const filters = [{ value: "", label: "All" }].concat(CRM_AUDIT_EVENT_OPTIONS);
  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = offset + events.length;
  const canPrev = offset > 0;
  const canNext = offset + events.length < total;
  const empty = crmAuditEmptyCopy();

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {filters.map(function (item) {
          const active = eventType === item.value;
          return (
            <button
              key={item.value || "all"}
              type="button"
              onClick={function () {
                setEventType(item.value);
                setOffset(0);
              }}
              className={`inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium ${
                active ? "bg-m-card text-white" : "text-m-text hover:bg-m-card/50 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {derived && !loading && !error ? (
        <p className="mt-4 text-xs text-m-text-muted">
          Showing recent CRM records until new activity is logged here.
        </p>
      ) : null}

      {loading ? (
        <div className="mt-6">
          <CrmListPending label="Loading audit log" />
        </div>
      ) : error ? (
        <div className="mt-6">
          <CrmUiError title="Audit" error={error} />
        </div>
      ) : events.length === 0 ? (
        <div className="mt-6">
          <CrmEmptyState
            title={empty.title}
            body={empty.body}
            action={
              <Link href={CRM_OPPORTUNITIES_HREF} className="ui-btn-primary px-4">
                Opportunities
              </Link>
            }
          />
        </div>
      ) : (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-m-text-muted">
              {pageStart}–{pageEnd} of {total}
              {derived ? " · from CRM records" : ""}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className="ui-btn px-3"
                disabled={!canPrev}
                onClick={function () {
                  setOffset(Math.max(0, offset - PAGE_SIZE));
                }}
              >
                Previous
              </button>
              <button
                type="button"
                className="ui-btn px-3"
                disabled={!canNext}
                onClick={function () {
                  setOffset(offset + PAGE_SIZE);
                }}
              >
                Next
              </button>
            </div>
          </div>
          <ol className="mt-3 space-y-3">
            {events.map(function (event) {
              const actor = crmAuditActorDisplay(event);
              return (
                <li key={event.id} className="ui-card px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-white">{event.summary}</p>
                    <p className="text-xs text-m-text-muted">{fmtStamp(event.createdAt)}</p>
                  </div>
                  <p className="mt-1 text-xs uppercase tracking-wide text-m-accent">
                    {crmAuditEventLabel(event.eventType)}
                  </p>
                  <p className="mt-2 text-sm text-m-text">
                    {actor}
                    {event.derived ? " · recorded from the CRM record" : ""}
                  </p>
                  {event.entityHref ? (
                    <Link
                      href={event.entityHref}
                      className="mt-2 inline-flex min-h-11 items-center text-sm text-m-accent hover:underline underline-offset-2"
                    >
                      {crmAuditEntityCta(event.entityType)}
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
