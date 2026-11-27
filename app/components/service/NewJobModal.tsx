"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { UiError } from "../UiStates";
import { formatHour, startTimeOptions } from "../../lib/service/dispatch";
import { createJob, fetchFormOptions, JobsRequestError } from "../../lib/service/jobsClient";
import {
  ARRIVAL_WINDOWS,
  JOB_DURATIONS,
  JOB_PRIORITIES,
  JOB_TYPES,
  defaultSummaryForType,
  formatJobNumber,
  type FormOptionsDto,
  type JobType,
} from "../../lib/service/jobsModel";
import { SERVICE_CUSTOMERS_HREF, serviceJobHref } from "../../lib/service/routes";

export type NewJobModalProps = {
  open: boolean;
  onClose: () => void;
  onCreated?: (href: string, message: string) => void;
};

const emptyForm = {
  customerId: "",
  locationId: "",
  jobType: "Repair" as JobType,
  priority: "Normal",
  durationHours: "2",
  date: "",
  startHour: "",
  technicianId: "",
  arrivalWindowMinutes: "",
  summary: "",
};

export default function NewJobModal({ open, onClose, onCreated }: NewJobModalProps) {
  const titleId = useId();
  const firstRef = useRef<HTMLSelectElement | null>(null);
  const [options, setOptions] = useState<FormOptionsDto | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(
    function () {
      if (!open) return;
      setForm(emptyForm);
      setErrors({});
      setSaving(false);
      fetchFormOptions()
        .then(function (data) {
          setOptions(data);
          setLoadError(null);
        })
        .catch(function (err: unknown) {
          setLoadError(err instanceof Error ? err.message : "Couldn't load the form.");
        });
    },
    [open]
  );

  useEffect(
    function () {
      if (!open) return;
      const t = window.setTimeout(function () {
        if (firstRef.current) firstRef.current.focus();
      }, 0);
      function onKey(event: KeyboardEvent) {
        if (event.key === "Escape") onClose();
      }
      document.addEventListener("keydown", onKey);
      return function () {
        window.clearTimeout(t);
        document.removeEventListener("keydown", onKey);
      };
    },
    [open, onClose]
  );

  const customers = options ? options.customers : [];
  const selectedCustomer = customers.filter(function (c) {
    return c.id === form.customerId;
  })[0];
  const locations = selectedCustomer ? selectedCustomer.locations : [];
  const techs = options ? options.technicians : [];
  const dayStart = options ? options.settings.dayStartHour : 7;
  const dayEnd = options ? options.settings.dayEndHour : 19;
  const times = startTimeOptions(dayStart, dayEnd, Number(form.durationHours) || 2);

  function setCustomer(id: string) {
    const cust = customers.filter(function (c) {
      return c.id === id;
    })[0];
    let locId = "";
    if (cust) {
      const primary = cust.locations.filter(function (l) {
        return l.isPrimary;
      })[0];
      locId = (primary || cust.locations[0] || { id: "" }).id;
    }
    setForm(function (prev) {
      return { ...prev, customerId: id, locationId: locId };
    });
  }

  async function submit() {
    const nextErrors: Record<string, string> = {};
    if (!form.customerId) nextErrors.customerId = "Customer is required.";
    if (!form.locationId) nextErrors.locationId = "Location is required.";
    setErrors(nextErrors);
    if (nextErrors.customerId || nextErrors.locationId) return;
    setSaving(true);
    try {
      const summary = form.summary.trim() || defaultSummaryForType(form.jobType);
      const body: Record<string, unknown> = {
        customerId: form.customerId,
        locationId: form.locationId,
        jobType: form.jobType,
        priority: form.priority,
        durationHours: Number(form.durationHours),
        summary: summary,
      };
      if (form.technicianId) body.technicianId = form.technicianId;
      if (form.date) body.date = form.date;
      if (form.startHour !== "") body.startHour = Number(form.startHour);
      if (form.arrivalWindowMinutes) body.arrivalWindowMinutes = Number(form.arrivalWindowMinutes);
      const data = await createJob(body);
      const job = data.job.job;
      const tech = data.job.technician;
      let message = "Job " + formatJobNumber(job.number) + " created. Assign it on the dispatch board.";
      if (tech && job.scheduledStart) {
        const first = tech.name.split(" ")[0];
        const time = new Intl.DateTimeFormat("en-US", {
          timeZone: options ? options.settings.timezone : "America/New_York",
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(job.scheduledStart));
        message = "Job " + formatJobNumber(job.number) + " scheduled for " + first + ", " + time + ".";
      }
      if (onCreated) onCreated(serviceJobHref(job.id), message);
      else onClose();
    } catch (err: unknown) {
      const message = err instanceof JobsRequestError ? err.message : "Couldn't create the job.";
      setErrors({ form: message });
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div className="svc-modal-overlay" onClick={onClose}>
      <div
        className="svc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={function (event) {
          event.stopPropagation();
        }}
      >
        <div className="flex items-center justify-between border-b border-m-border px-4 py-3">
          <h2 id={titleId} className="text-base font-semibold text-m-text">
            New job
          </h2>
          <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-m-text-muted" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="space-y-3 px-4 py-4">
          {loadError ? <UiError error={loadError} /> : null}
          {options && customers.length === 0 ? (
            <p className="text-sm text-m-text">
              Add a customer first.{" "}
              <Link href={SERVICE_CUSTOMERS_HREF} className="font-semibold text-m-accent underline">
                New customer
              </Link>
            </p>
          ) : null}
          <div className="svc-field">
            <label htmlFor="svc-new-customer">Customer</label>
            <select
              id="svc-new-customer"
              ref={firstRef}
              value={form.customerId}
              onChange={function (e) {
                setCustomer(e.target.value);
              }}
            >
              <option value="">Select a customer</option>
              {customers.map(function (c) {
                return (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                );
              })}
            </select>
            {errors.customerId ? <p className="text-xs" style={{ color: "var(--svc-bad, #f06b5f)" }}>{errors.customerId}</p> : null}
          </div>
          <div className="svc-field">
            <label htmlFor="svc-new-location">Location</label>
            <select
              id="svc-new-location"
              value={form.locationId}
              onChange={function (e) {
                setForm(function (prev) {
                  return { ...prev, locationId: e.target.value };
                });
              }}
            >
              <option value="">Select a location</option>
              {locations.map(function (l) {
                return (
                  <option key={l.id} value={l.id}>
                    {l.label}: {l.address}
                  </option>
                );
              })}
            </select>
            {errors.locationId ? <p className="text-xs" style={{ color: "var(--svc-bad, #f06b5f)" }}>{errors.locationId}</p> : null}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="svc-field">
              <label htmlFor="svc-new-type">Job type</label>
              <select
                id="svc-new-type"
                value={form.jobType}
                onChange={function (e) {
                  setForm(function (prev) {
                    return { ...prev, jobType: e.target.value as JobType };
                  });
                }}
              >
                {JOB_TYPES.map(function (t) {
                  return (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="svc-field">
              <label htmlFor="svc-new-priority">Priority</label>
              <select
                id="svc-new-priority"
                value={form.priority}
                onChange={function (e) {
                  setForm(function (prev) {
                    return { ...prev, priority: e.target.value };
                  });
                }}
              >
                {JOB_PRIORITIES.map(function (p) {
                  return (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="svc-field">
              <label htmlFor="svc-new-dur">Duration</label>
              <select
                id="svc-new-dur"
                value={form.durationHours}
                onChange={function (e) {
                  setForm(function (prev) {
                    return { ...prev, durationHours: e.target.value };
                  });
                }}
              >
                {JOB_DURATIONS.map(function (d) {
                  return (
                    <option key={d} value={d}>
                      {d} h
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="svc-field">
              <label htmlFor="svc-new-date">Date</label>
              <input
                id="svc-new-date"
                type="date"
                value={form.date}
                onChange={function (e) {
                  setForm(function (prev) {
                    return { ...prev, date: e.target.value };
                  });
                }}
              />
            </div>
            <div className="svc-field">
              <label htmlFor="svc-new-start">Start time</label>
              <select
                id="svc-new-start"
                value={form.startHour}
                onChange={function (e) {
                  setForm(function (prev) {
                    return { ...prev, startHour: e.target.value };
                  });
                }}
              >
                <option value="">None</option>
                {times.map(function (h) {
                  return (
                    <option key={h} value={h}>
                      {formatHour(h)}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="svc-field">
              <label htmlFor="svc-new-tech">Technician</label>
              <select
                id="svc-new-tech"
                value={form.technicianId}
                onChange={function (e) {
                  setForm(function (prev) {
                    return { ...prev, technicianId: e.target.value };
                  });
                }}
              >
                <option value="">Unassigned</option>
                {techs.map(function (t) {
                  return (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="svc-field">
              <label htmlFor="svc-new-window">Arrival window</label>
              <select
                id="svc-new-window"
                value={form.arrivalWindowMinutes}
                onChange={function (e) {
                  setForm(function (prev) {
                    return { ...prev, arrivalWindowMinutes: e.target.value };
                  });
                }}
              >
                <option value="">None</option>
                {ARRIVAL_WINDOWS.map(function (m) {
                  return (
                    <option key={m} value={m}>
                      {m / 60} h
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
          <div className="svc-field">
            <label htmlFor="svc-new-summary">What&apos;s the problem?</label>
            <textarea
              id="svc-new-summary"
              placeholder="e.g. Furnace blowing cold air"
              value={form.summary}
              onChange={function (e) {
                setForm(function (prev) {
                  return { ...prev, summary: e.target.value };
                });
              }}
            />
          </div>
          {errors.form ? <UiError error={errors.form} /> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-m-border px-4 py-3">
          <button type="button" className="inline-flex min-h-11 items-center rounded-lg border border-m-border px-4 text-sm text-m-text" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || !options || customers.length === 0}
            className="inline-flex min-h-11 items-center rounded-lg bg-m-accent px-4 text-sm font-semibold text-m-on-accent disabled:opacity-60"
            onClick={submit}
          >
            {saving ? "Creating…" : "Create job"}
          </button>
        </div>
      </div>
    </div>
  );
}
