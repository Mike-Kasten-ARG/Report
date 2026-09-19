const TONE: Record<string, string> = {
  kpi: "bg-m-accent/80",
  table: "bg-white/50",
  chart: "bg-m-accent-2/80",
  narrative: "bg-amber-300/80",
  scorecard: "bg-emerald-400/70",
  text: "bg-white/30",
  image: "bg-white/20",
  spacer: "bg-white/10",
  divider: "bg-white/15",
};

export default function ReportThumb({
  blockTypes,
  draft,
  archived,
}: {
  blockTypes: string[];
  draft?: boolean;
  archived?: boolean;
}) {
  const bars = blockTypes.length ? blockTypes.slice(0, 5) : [];
  return (
    <div
      className={
        "relative h-12 w-9 shrink-0 rounded-[3px] border overflow-hidden " +
        (archived ? "border-m-border/60 opacity-60" : "border-m-border bg-[#f3ead8]")
      }
      aria-hidden="true"
    >
      <div className="absolute inset-x-0 top-0 h-2 bg-[#8b1e3f]/80" />
      <div className="absolute inset-x-1 top-3 bottom-1 flex flex-col gap-0.5">
        {draft && !bars.length ? (
          <div className="flex-1 border border-dashed border-[#8b1e3f]/35 rounded-[2px]" />
        ) : (
          bars.map(function (type) {
            return <div key={type} className={"h-1.5 rounded-[1px] " + (TONE[type] || "bg-black/20")} />;
          })
        )}
      </div>
    </div>
  );
}
