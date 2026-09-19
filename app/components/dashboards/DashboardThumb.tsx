const TONE: Record<string, string> = {
  kpi: "bg-m-accent/80",
  chart: "bg-m-accent-2/80",
  table: "bg-white/50",
  text: "bg-white/30",
  ask: "bg-amber-300/80",
};

export default function DashboardThumb({
  widgetTypes,
  draft,
  archived,
}: {
  widgetTypes: string[];
  draft?: boolean;
  archived?: boolean;
}) {
  const tiles = widgetTypes.length ? widgetTypes.slice(0, 4) : [];
  return (
    <div
      className={
        "relative h-9 w-14 shrink-0 rounded-[3px] border overflow-hidden " +
        (archived ? "border-m-border/60 opacity-60" : "border-m-border bg-[#1b2433]")
      }
      aria-hidden="true"
    >
      <div className="absolute inset-x-0 top-0 h-1.5 bg-m-accent/70" />
      <div className="absolute inset-x-1 top-2.5 bottom-1 grid grid-cols-2 gap-0.5">
        {draft && !tiles.length ? (
          <div className="col-span-2 border border-dashed border-white/25 rounded-[2px]" />
        ) : (
          tiles.map(function (type) {
            return <div key={type} className={"rounded-[1px] " + (TONE[type] || "bg-white/20")} />;
          })
        )}
      </div>
    </div>
  );
}
