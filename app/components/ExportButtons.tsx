"use client";

import { withExportFormat, type ExportFormat } from "../lib/export/href";

type ExportButtonsProps = {
  path: string;
  suffix?: string;
  csvLabel?: string;
  xlsxLabel?: string;
  showXlsx?: boolean;
};

function hrefFor(path: string, suffix: string, format: ExportFormat) {
  return withExportFormat(path, suffix || "", format);
}

export default function ExportButtons({
  path,
  suffix = "",
  csvLabel = "Export CSV",
  xlsxLabel = "Export Excel",
  showXlsx = true,
}: ExportButtonsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={hrefFor(path, suffix, "csv")}
        className="inline-flex items-center px-3 py-2 bg-m-accent text-m-on-accent rounded text-sm hover:opacity-90"
      >
        {csvLabel}
      </a>
      {showXlsx ? (
        <a
          href={hrefFor(path, suffix, "xlsx")}
          className="inline-flex items-center px-3 py-2 rounded border border-m-border text-sm text-white hover:border-m-accent"
        >
          {xlsxLabel}
        </a>
      ) : null}
    </div>
  );
}
