"use client";

export default function JobSummaryCard({
  value,
  readOnly,
  onSave,
}: {
  value: string;
  readOnly?: boolean;
  onSave: (summary: string) => void;
}) {
  return (
    <section className="rounded-xl border border-m-border bg-m-card p-4">
      <h2 className="text-[15px] font-semibold text-m-text">Job summary</h2>
      <textarea
        className="mt-3 w-full min-h-[5.5rem] rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text"
        defaultValue={value}
        key={value}
        readOnly={readOnly}
        onBlur={function (event) {
          const next = event.target.value.trim();
          if (!readOnly && next && next !== value) onSave(next);
        }}
      />
    </section>
  );
}
