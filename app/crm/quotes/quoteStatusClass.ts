/**
 * Quote status pill classes. Light ink is AA on the 15% Tailwind fills;
 * `dark:` keeps the existing dark-theme sky/amber/emerald-200 colors.
 */
export function statusClass(status: string) {
  const raw = String(status || "").toLowerCase();
  if (raw === "converted") return "bg-sky-500/15 text-sky-700 dark:text-sky-200";
  if (raw === "expired") return "bg-amber-500/15 text-amber-800 dark:text-amber-200";
  if (raw === "open") return "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200";
  return "bg-white/5 text-m-text-muted";
}
