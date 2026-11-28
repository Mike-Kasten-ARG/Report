"use client";

import EquipmentTable from "../customers/EquipmentTable";
import type { FormTechnicianDto, JobDetailDto } from "../../../lib/service/jobsModel";
import JobMoneyCard from "./JobMoneyCard";
import JobScheduleCard from "./JobScheduleCard";
import JobSummaryCard from "./JobSummaryCard";

export default function JobOverviewTab({
  detail,
  technicians,
  timezone,
  readOnly,
  onAssign,
  onPatch,
  onQuote,
}: {
  detail: JobDetailDto;
  technicians: FormTechnicianDto[];
  timezone: string;
  readOnly?: boolean;
  onAssign: (technicianId: string | null) => void;
  onPatch: (body: Record<string, unknown>) => void | Promise<unknown>;
  onQuote: (installedEquipmentId: string, mode: "full" | "repair") => void;
}) {
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
      <div className="space-y-4">
        <section className="rounded-xl border border-m-border bg-m-card p-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-m-text">Equipment at this location</h2>
            <p className="text-xs text-m-text-muted">Quote a whole-unit replacement or a component repair</p>
          </div>
          <EquipmentTable locationId={detail.location.id} jobId={detail.job.id} onQuote={onQuote} />
        </section>
        <JobSummaryCard value={detail.job.summary} readOnly={readOnly} onSave={function (summary) {
          onPatch({ summary: summary });
        }} />
      </div>
      <div className="space-y-4">
        <JobScheduleCard
          detail={detail}
          technicians={technicians}
          timezone={timezone}
          readOnly={readOnly}
          onAssign={onAssign}
          onPatch={onPatch}
        />
        <JobMoneyCard money={detail.money} />
      </div>
    </div>
  );
}
