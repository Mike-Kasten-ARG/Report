"use client";

const SELECT_CLASS =
  "bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-[#c2185b]";

export function FilterSelect({
  title,
  value,
  options,
  allLabel,
  onChange,
}: {
  title: string;
  value: string;
  options: string[];
  allLabel: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
      {title}
      <select value={value || "all"} onChange={(e) => onChange(e.target.value)} className={SELECT_CLASS} title={title}>
        <option value="all">{allLabel}</option>
        {value && value !== "all" && options.indexOf(value) === -1 ? <option value={value}>{value}</option> : null}
        {options.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function compactMoney(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(2) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function compactCount(n: number) {
  const abs = Math.abs(n || 0);
  if (abs >= 1000000) return (abs / 1000000).toFixed(3) + "M";
  if (abs >= 1000) return (abs / 1000).toFixed(3) + "K";
  return abs.toLocaleString("en-US");
}

export function clip(text: string, n: number) {
  const value = String(text || "");
  if (value.length <= n) return value;
  return value.slice(0, n - 1) + "…";
}
