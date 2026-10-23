import { NextResponse } from "next/server";
import { auditActorFromTenant, writeAuditEvent } from "../audit";
import { demoPayload } from "../demo/session";
import { formatWithUnit } from "../format/display";
import { buildXlsxBuffer } from "../writeXlsx";
import type { ExportFormat } from "./href";

export type { ExportFormat };
export { withExportFormat } from "./href";

export type ExportColumn = {
  key: string;
  label: string;
  format?: string;
  uomKey?: string;
};

export type TableExportInput = {
  request: Request;
  tenant?: { userId: string; username: string; tenantId: string } | null;
  action: string;
  entityId: string;
  filenameBase: string;
  sheetName: string;
  columns: ExportColumn[];
  rows: any[];
  note?: string;
  truncated?: boolean;
  totalRows?: number;
};

export function fileStamp() {
  return new Date().toISOString().slice(0, 10);
}

export function parseExportFormat(request: Request): ExportFormat | null {
  const raw = new URL(request.url).searchParams.get("format");
  const value = String(raw || "").trim().toLowerCase();
  if (value === "csv") return "csv";
  if (value === "xlsx" || value === "excel" || value === "xls") return "xlsx";
  return null;
}

export function csvEscape(value: string) {
  if (/[",\n\r]/.test(value)) return '"' + value.replace(/"/g, '""') + '"';
  return value;
}

function cellText(value: any, format?: string, unit?: unknown) {
  if (value == null || value === "") return "";
  let text = "";
  if (format === "date") {
    const raw = String(value);
    text = /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
  } else if (format === "money" || format === "number") {
    const n = Number(value);
    text = Number.isFinite(n) ? String(n) : String(value);
  } else {
    text = String(value);
  }
  return formatWithUnit(text, unit);
}

export function buildCsvText(options: { columns: ExportColumn[]; rows: any[]; note?: string }) {
  const lines: string[] = [];
  lines.push(options.columns.map((col) => csvEscape(col.label)).join(","));
  for (let i = 0; i < options.rows.length; i++) {
    const row = options.rows[i];
    lines.push(
      options.columns
        .map((col) => csvEscape(cellText(row[col.key], col.format, col.uomKey ? row[col.uomKey] : "")))
        .join(",")
    );
  }
  if (options.note) lines.push(csvEscape(options.note));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function safeFileBase(name: string) {
  const cleaned = String(name || "export")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (cleaned || "export").slice(0, 80);
}

export async function respondTableExport(
  input: TableExportInput & { format: ExportFormat }
): Promise<NextResponse> {
  const stamp = fileStamp();
  const base = safeFileBase(input.filenameBase);
  const filename = input.format === "csv" ? base + "-" + stamp + ".csv" : base + "-" + stamp + ".xlsx";
  const rows = await demoPayload(input.rows);
  const body =
    input.format === "csv"
      ? Buffer.from(buildCsvText({ columns: input.columns, rows: rows, note: input.note }), "utf8")
      : buildXlsxBuffer({
          sheetName: input.sheetName,
          columns: input.columns,
          rows: rows,
          note: input.note,
        });
  const contentType =
    input.format === "csv"
      ? "text/csv; charset=utf-8"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const actor = auditActorFromTenant(input.tenant);
  await writeAuditEvent({
    request: input.request,
    tenantId: actor.tenantId,
    actorUserId: actor.actorUserId,
    actorUsername: actor.actorUsername,
    action: input.action,
    entityType: "export",
    entityId: input.entityId,
    summary: "Exported " + filename + " (" + input.rows.length + " rows)",
    after: {
      filename: filename,
      format: input.format,
      rowCount: input.rows.length,
      truncated: !!input.truncated,
      totalRows: input.totalRows == null ? input.rows.length : input.totalRows,
    },
  });
  return new NextResponse(new Uint8Array(body), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": 'attachment; filename="' + filename + '"',
      "Cache-Control": "no-store",
    },
  });
}

export async function exportIfRequested(
  request: Request,
  tenant: TableExportInput["tenant"],
  spec: Omit<TableExportInput, "request" | "tenant">
): Promise<NextResponse | null> {
  const format = parseExportFormat(request);
  if (!format) return null;
  return respondTableExport({
    request: request,
    tenant: tenant,
    format: format,
    action: spec.action,
    entityId: spec.entityId,
    filenameBase: spec.filenameBase,
    sheetName: spec.sheetName,
    columns: spec.columns,
    rows: spec.rows,
    note: spec.note,
    truncated: spec.truncated,
    totalRows: spec.totalRows,
  });
}
