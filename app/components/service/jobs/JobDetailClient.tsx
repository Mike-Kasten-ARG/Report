"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import JobEstimatesTab from "../estimates/JobEstimatesTab";
import JobInvoiceTab from "../invoices/JobInvoiceTab";
import { UiError, UiLoading } from "../../UiStates";
import { DEFAULT_TIMEZONE } from "../../../lib/service/dispatch";
import {
  fetchFormOptions,
  fetchJob,
  JobsRequestError,
  patchJob,
  postJobAssign,
  postJobStatus,
  postQuickAdd,
} from "../../../lib/service/jobsClient";
import {
  formatOverlapToast,
  isTechnicianActor,
  type FormSelfDto,
  type FormTechnicianDto,
  type JobDetailDto,
  type JobStatus,
} from "../../../lib/service/jobsModel";
import { createdToastDecision } from "./createdToast";
import { SERVICE_JOBS_HREF, serviceJobHref, type ServiceJobTab } from "../../../lib/service/routes";
import JobHeader from "./JobHeader";
import JobOverviewTab from "./JobOverviewTab";
import JobStepper from "./JobStepper";
import JobTabs from "./JobTabs";
import { Toast } from "./Toast";
import "./serviceJobs.css";

function parseTab(value?: string | null): ServiceJobTab {
  if (value === "estimates" || value === "invoice") return value;
  return "overview";
}

export default function JobDetailClient({
  jobId,
  tab,
  created,
}: {
  jobId: string;
  tab?: string;
  created?: string;
}) {
  const router = useRouter();
  const active = parseTab(tab);
  const [detail, setDetail] = useState<JobDetailDto | null>(null);
  const [technicians, setTechnicians] = useState<FormTechnicianDto[]>([]);
  const [self, setSelf] = useState<FormSelfDto | null>(null);
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const createdShown = useRef(false);

  const load = useCallback(
    function () {
      setLoading(true);
      setError(null);
      setNotFound(false);
      Promise.all([fetchJob(jobId), fetchFormOptions().catch(function () {
        return null;
      })])
        .then(function (pair) {
          setDetail(pair[0]);
          if (pair[1]) {
            setTechnicians(pair[1].technicians);
            setTimezone(pair[1].settings.timezone);
            setSelf(pair[1].self);
          }
        })
        .catch(function (err: unknown) {
          if (err instanceof JobsRequestError && err.status === 404) {
            setNotFound(true);
            return;
          }
          const statusCode = err instanceof JobsRequestError ? err.status : undefined;
          setError({ message: err instanceof Error ? err.message : "Couldn't load this job.", status: statusCode });
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [jobId]
  );

  useEffect(
    function () {
      load();
    },
    [load]
  );

  useEffect(
    function () {
      if (createdShown.current) return;
      const decision = createdToastDecision({
        created: created,
        loading: loading,
        notFound: notFound,
        job: detail ? detail.job : null,
      });
      if (decision.waitForLoad) return;
      if (!decision.stripCreatedParam && !decision.toast) return;
      createdShown.current = true;
      if (decision.toast) setToast(decision.toast);
      if (decision.stripCreatedParam) {
        router.replace(serviceJobHref(jobId, active === "overview" ? undefined : active), { scroll: false });
      }
    },
    [created, loading, notFound, detail, jobId, router, active]
  );

  function setTab(next: ServiceJobTab) {
    router.replace(serviceJobHref(jobId, next), { scroll: false });
  }

  async function mark(to: JobStatus, extra?: { reason?: string; note?: string }) {
    try {
      const data = await postJobStatus(jobId, to, extra);
      setDetail(data.job);
      setToast("Saved");
    } catch (err: unknown) {
      setToast(err instanceof Error ? err.message : "Couldn't update status.");
    }
  }

  async function assign(technicianId: string | null) {
    try {
      const data = await postJobAssign(jobId, { technicianId: technicianId });
      setDetail(data.job);
      if (data.overlaps && data.overlaps.length) {
        const techName = data.job.technician ? data.job.technician.name.split(" ")[0] : "";
        setToast(formatOverlapToast(data.overlaps, techName));
      } else {
        setToast("Saved");
      }
    } catch (err: unknown) {
      setToast(err instanceof Error ? err.message : "Couldn't assign.");
    }
  }

  async function savePatch(body: Record<string, unknown>): Promise<string | null> {
    try {
      const data = await patchJob(jobId, body);
      setDetail(data.job);
      setToast("Saved");
      return null;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Couldn't save.";
      setToast(message);
      return message;
    }
  }

  async function quote(installedEquipmentId: string, mode: "full" | "repair") {
    try {
      await postQuickAdd(jobId, installedEquipmentId, mode);
      setTab("estimates");
    } catch (err: unknown) {
      if (err instanceof JobsRequestError && err.status === 404) {
        setToast("Estimates aren't available yet.");
        return;
      }
      setToast(err instanceof Error ? err.message : "Estimates aren't available yet.");
    }
  }

  if (loading) return <UiLoading label="Loading job" />;
  if (notFound) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-m-text">Job not found</h1>
        <p className="mt-2 text-sm text-m-text-muted">This job isn’t in this company, or the link is wrong.</p>
        <Link href={SERVICE_JOBS_HREF} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-m-text underline">
          Back to Jobs
        </Link>
      </div>
    );
  }
  if (error) return <UiError error={error.message} status={error.status} onRetry={load} />;
  if (!detail) return null;
  const readOnly = self ? isTechnicianActor(self) : false;

  return (
    <div>
      <JobHeader
        detail={detail}
        readOnly={readOnly}
        onMark={function (to) {
          mark(to);
        }}
        onCancel={function () {
          setCancelOpen(true);
        }}
      />
      <JobStepper status={detail.job.status} />
      <JobTabs tab={active} estimateCount={detail.money.estimates.length} onTab={setTab} />
      {active === "overview" ? (
        <JobOverviewTab
          detail={detail}
          technicians={technicians}
          timezone={timezone}
          readOnly={readOnly}
          onAssign={assign}
          onPatch={savePatch}
          onQuote={quote}
        />
      ) : null}
      {active === "estimates" ? (
        <div className="mt-4">
          <JobEstimatesTab jobId={jobId} onChanged={load} />
        </div>
      ) : null}
      {active === "invoice" ? (
        <div className="mt-4">
          <JobInvoiceTab jobId={jobId} onChanged={load} />
        </div>
      ) : null}
      {cancelOpen ? (
        <div className="svc-modal-overlay" onClick={function () { setCancelOpen(false); }}>
          <div
            className="svc-modal p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Cancel job"
            onClick={function (e) {
              e.stopPropagation();
            }}
          >
            <h2 className="text-base font-semibold">Cancel job</h2>
            <textarea
              className="mt-3 w-full min-h-[5rem] rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm"
              placeholder="Reason (optional)"
              value={cancelReason}
              onChange={function (e) {
                setCancelReason(e.target.value);
              }}
            />
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" className="min-h-11 rounded-lg border border-m-border px-4 text-sm" onClick={function () { setCancelOpen(false); }}>
                Keep job
              </button>
              <button
                type="button"
                className="min-h-11 rounded-lg bg-m-accent px-4 text-sm font-semibold text-m-on-accent"
                onClick={function () {
                  setCancelOpen(false);
                  mark("canceled", { reason: cancelReason });
                }}
              >
                Cancel job
              </button>
            </div>
          </div>
        </div>
      ) : null}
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
