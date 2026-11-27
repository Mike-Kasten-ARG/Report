"use client";

export default function DensityToggle({
  density,
  onDensity,
}: {
  density: "compact" | "comfortable";
  onDensity: (next: "compact" | "comfortable") => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-m-border bg-m-dark p-0.5 text-sm">
      {(["compact", "comfortable"] as const).map(function (key) {
        const active = density === key;
        return (
          <button
            key={key}
            type="button"
            className={
              "min-h-11 rounded-md px-3 capitalize " + (active ? "bg-m-card font-semibold text-m-text" : "text-m-text-muted")
            }
            onClick={function () {
              onDensity(key);
            }}
          >
            {key === "compact" ? "Compact" : "Comfortable"}
          </button>
        );
      })}
    </div>
  );
}
