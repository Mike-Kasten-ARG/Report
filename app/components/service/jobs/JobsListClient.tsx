"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { UiEmpty, UiError, UiLoading } from "../../UiStates";
import { DEFAULT_TIMEZONE } from "../../../lib/service/dispatch";
import { fetchFormOptions, fetchJobs, JobsRequestError } from "../../../lib/service/jobsClient";
import { isJobStatus, type JobCounts, type JobListRow, type JobStatus } from "../../../lib/service/jobsModel";
import { SERVICE_JOBS_HREF } from "../../../lib/service/routes";
import NewJobModal from "../NewJobModal";
import JobStatusPills from "./JobStatusPills";
import JobsTable from "./JobsTable";
import { Toast } from "./Toast";
import "./serviceJobs.css";

const EMPTY_COUNTS: JobCounts = {
  all: 0,
  unassigned: 0,
  scheduled: 0,
  dispatched: 0,
  working: 0,
  done: 0,
  invoiced: 0,
  canceled: 0,
};

export default function JobsListClient({
  status,
  openNew,
}: {
  status?: string;
  openNew?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const selected: JobStatus | "all" = status && isJobStatus(status) ? status : "all";
  const [jobs, setJobs] = useState<JobListRow[]>([]);
  const [counts, setCounts] = useState<JobCounts>(EMPTY_COUNTS);
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [modalOpen, setModalOpen] = useState(!!openNew);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(function () {
    setLoading(true);
    setError(null);
    Promise.all([fetchJobs(selected === "all" ? null : selected), fetchFormOptions().catch(function () {
      return null;
    })])
      .then(function (pair) {
        setJobs(pair[0].jobs);
        setCounts(pair[0].counts);
        if (pair[1]) setTimezone(pair[1].settings.timezone);
      })
      .catch(function (err: unknown) {
        const statusCode = err instanceof JobsRequestError ? err.status : undefined;
        const message = err instanceof Error ? err.message : "Couldn't load jobs.";
        setError({ message: message, status: statusCode });
      })
      .finally(function () {
        setLoading(false);
      });
  }, [selected]);

  useEffect(
    function () {
      load();
    },
    [load]
  );

  useEffect(
    function () {
      setModalOpen(!!openNew);
    },
    [openNew]
  );

  function setFilter(next: JobStatus | "all") {
    const params = new URLSearchParams();
    if (next !== "all") params.set("status", next);
    const q = params.toString();
    router.replace(q ? pathname + "?" + q : pathname);
  }

  function closeModal() {
    setModalOpen(false);
    if (openNew) router.replace(SERVICE_JOBS_HREF);
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-m-text">Jobs</h1>
      <p className="mt-1 text-sm text-m-text-muted">{counts.all} jobs</p>
      <JobStatusPills counts={counts} selected={selected} onSelect={setFilter} />
      {loading ? (
        <div className="mt-6">
          <UiLoading label="Loading jobs" />
        </div>
      ) : error ? (
        <div className="mt-6">
          <UiError error={error.message} status={error.status} onRetry={load} />
        </div>
      ) : jobs.length === 0 ? (
        <div className="mt-6">
          <UiEmpty>
            <p>No jobs in this filter.</p>
          </UiEmpty>
        </div>
      ) : (
        <JobsTable jobs={jobs} timezone={timezone} />
      )}
      <NewJobModal
        open={modalOpen}
        onClose={closeModal}
        onCreated={function (href, message) {
          setToast(message);
          closeModal();
          router.push(href);
        }}
      />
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
