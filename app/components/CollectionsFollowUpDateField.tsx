"use client";

type FollowUpDateFieldProps = {
  taskId: string;
  followUpAt: string | null;
  disabled?: boolean;
  onSave: (taskId: string, followUpAt: string | null) => void;
};

export default function CollectionsFollowUpDateField({
  taskId,
  followUpAt,
  disabled,
  onSave,
}: FollowUpDateFieldProps) {
  return (
    <label className="inline-flex min-w-[9.5rem] flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
      Follow-up
      <input
        type="date"
        value={followUpAt || ""}
        disabled={disabled}
        className="ui-input min-h-11"
        onChange={function (event) {
          const next = event.target.value || "";
          onSave(taskId, next || null);
        }}
      />
    </label>
  );
}
