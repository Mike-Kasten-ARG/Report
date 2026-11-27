"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { UiEmpty, UiError, UiLoading } from "../../UiStates";
import { formatLongDate, parseDateParam } from "../../../lib/service/dispatch";
import { fetchMyDay, JobsRequestError, postJobStatus } from "../../../lib/service/jobsClient";
import type { JobStatus, MyDayDto } from "../../../lib/service/jobsModel";
import { SERVICE_SETTINGS_HREF } from "../../../lib/service/routes";
import DispatchDateNav from "../dispatch/DispatchDateNav";
import MyDayJobCard from "./MyDayJobCard";
import { Toast } from "./Toast";
import "./serviceJobs.css";

export default function MyDayClient({ date, tech }: { date?: string; tech?: string }) {
  const router = useRouter();
  const [data, setData] = useState<MyDayDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(
    function () {
      setLoading(true);
      setError(null);
      fetchMyDay(date || null, tech || null)
        .then(function (body) {
          setData(body);
        })
        .catch(function (err: unknown) {
          setError({
            message: err instanceof Error ? err.message : "Couldn't load My Day.",
            status: err instanceof JobsRequestError ? err.status : undefined,
          });
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [date, tech]
  );

  useEffect(
    function () {
      load();
    },
    [load]
  );

  function goDate(next: string) {
    const tz = data ? data.timezone : "America/New_York";
    const ymd = next || parseDateParam(null, tz);
    const params = new URLSearchParams();
    params.set("date", ymd);
    if (tech) params.set("tech", tech);
    router.replace("/service/my-day?" + params.toString(), { scroll: false });
  }

  function setTech(id: string) {
    const params = new URLSearchParams();
    if (data) params.set("date", data.date);
    if (id) params.set("tech", id);
    const q = params.toString();
    router.replace("/service/my-day" + (q ? "?" + q : ""), { scroll: false });
  }

  async function act(id: string, to: JobStatus, note?: string) {
    try {
      await postJobStatus(id, to, note ? { note: note } : undefined);
      setToast("Saved");
      load();
    } catch (err: unknown) {
      setToast(err instanceof Error ? err.message : "Couldn't update.");
    }
  }

  if (loading && !data) return <UiLoading label="Loading My Day" />;
  if (error) return <UiError error={error.message} status={error.status} onRetry={load} />;
  if (!data) return null;

  const unlinked = !data.technician && !(data.technicians && data.technicians.length);
  const picker = data.technicians;

  return (
    <div className="mx-auto max-w-md">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-m-text">My Day</h1>
          <p className="mt-1 text-sm text-m-text-muted">
            {formatLongDate(data.date, data.timezone).replace(/, \d{4}$/, "")}
            {data.technician ? " · " + data.technician.name : ""}
          </p>
        </div>
        <DispatchDateNav date={data.date} onDate={goDate} />
      </div>
      {picker ? (
        <div className="svc-field mt-4">
          <label htmlFor="svc-myday-tech">Technician</label>
          <select
            id="svc-myday-tech"
            value={data.technician ? data.technician.id : ""}
            onChange={function (e) {
              setTech(e.target.value);
            }}
          >
            <option value="">Choose a technician</option>
            {picker.map(function (t) {
              return (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              );
            })}
          </select>
        </div>
      ) : null}
      {unlinked && !picker ? (
        <p className="mt-6 text-sm text-m-text">
          Your login isn&apos;t linked to a technician yet. Ask your office to link you under{" "}
          <a href={SERVICE_SETTINGS_HREF} className="text-m-accent underline">
            Settings → Technicians
          </a>
          .
        </p>
      ) : null}
      <div className="mt-4 space-y-3">
        {data.jobs.length === 0 && data.technician ? (
          <UiEmpty>
            <p>No jobs on your schedule today.</p>
          </UiEmpty>
        ) : (
          data.jobs.map(function (job) {
            return <MyDayJobCard key={job.id} job={job} timezone={data.timezone} onAction={act} />;
          })
        )}
      </div>
      {toast ? (
        <Toast
          message={toast}
          onDone={function () {
            setToast(null);
          }}
        />
      ) : null}
    </div>
  );
}
