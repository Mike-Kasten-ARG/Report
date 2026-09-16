export type ExportFormat = "csv" | "xlsx";

export function withExportFormat(path: string, suffix: string, format: ExportFormat) {
  const base = path + (suffix || "");
  if (base.indexOf("?") >= 0) return base + "&format=" + format;
  return base + "?format=" + format;
}
