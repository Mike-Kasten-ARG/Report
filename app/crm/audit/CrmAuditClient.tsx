"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmListPending from "../../components/crm/CrmListPending";
import { UiError } from "../../components/UiStates";
import { fetchCrmAudit } from "../../lib/crm/auditClient";
import { CRM_AUDIT_EVENT_LABELS, crmAuditEventLabel, type CrmAuditEvent } from "../../lib/crm/auditModel";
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

function entityLabel(event: CrmAuditEvent) {
  const type = String(event.entityType || "").trim();
  if (!type) return event.entityId || "—";
  return type.charAt(0).toUpperCase() + type.slice(1);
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

  const filters = [{ id: "", name: "All" }].concat(
    Object.keys(CRM_AUDIT_EVENT_LABELS).map(function (value) {
      return { id: value, name: CRM_AUDIT_EVENT_LABELS[value] };
    })
  );
  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = offset + events.length;
  const canPrev = offset > 0;
  const canNext = offset + events.length < total;

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {filters.map(function (item) {
          const active = eventType === item.id;
          return (
            <button
              key={item.id || "all"}
              type="button"
              onClick={function () {
                setEventType(item.id);
                setOffset(0);
              }}
              className={`inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium ${
                active ? "bg-m-card text-white" : "text-m-text hover:bg-m-card/50 hover:text-white"
              }`}
            >
              {item.name}
            </button>
          );
        })}
      </div>

      {derived && !loading && !error ? (
        <p className="mt-4 text-xs text-m-text-muted">
          Showing recent creates from CRM records (<code className="text-white/80">created_at</code>) until the audit
          table has rows of its own.
        </p>
      ) : null}

      {loading ? (
        <div className="mt-6">
          <CrmListPending label="Loading audit log" />
        </div>
      ) : error ? (
        <div className="mt-6">
          <UiError title="Audit" error={error} />
        </div>
      ) : events.length === 0 ? (
        <div className="mt-6">
          <CrmEmptyState
            title="No audit events yet"
            body="Creates of opportunities, quotes, contacts, and activity notes will land here."
            action={
              <Link href={CRM_OPPORTUNITIES_HREF} className="ui-btn-primary px-4">
                Opportunities
              </Link>
            }
          />
        </div>
      ) : (
        <div className="ui-card mt-6 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-m-border px-4 py-3">
            <p className="text-sm text-m-text-muted">
              {pageStart}–{pageEnd} of {total}
              {derived ? " · from records" : ""}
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
          <div className="overflow-x-auto table-scroll">
            <table className="w-full min-w-[52rem] text-sm">
              <thead>
                <tr className="border-b border-m-border">
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Timestamp</th>
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Actor</th>
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Event</th>
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Entity</th>
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Summary</th>
                </tr>
              </thead>
              <tbody>
                {events.map(function (event) {
                  return (
                    <tr key={event.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                      <td className="whitespace-nowrap px-4 py-3 text-white/90">{fmtStamp(event.createdAt)}</td>
                      <td className="px-4 py-3 text-white/90">
                        {event.actorLabel || "—"}
                        {event.derived ? (
                          <span className="mt-0.5 block text-[11px] text-m-text-muted">from record</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-white">{crmAuditEventLabel(event.eventType)}</td>
                      <td className="px-4 py-3">
                        {event.entityHref ? (
                          <Link
                            href={event.entityHref}
                            className="text-m-accent hover:underline underline-offset-2"
                          >
                            {entityLabel(event)}
                            {event.entityId ? " · " + event.entityId : ""}
                          </Link>
                        ) : (
                          <span className="text-white/90">
                            {entityLabel(event)}
                            {event.entityId ? " · " + event.entityId : ""}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-white/90">{event.summary}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
