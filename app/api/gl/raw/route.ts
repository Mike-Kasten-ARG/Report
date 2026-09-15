import { NextResponse } from "next/server";
import { buildXlsxBuffer } from "../../../lib/writeXlsx";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import {
  lastNMonths,
  loadGlPeriods,
  matchesGroups,
  matchesReport,
  monthKey,
  monthLabel,
  parseGlQuery,
  pctChange,
  uniqueSorted,
} from "../../../lib/glLib";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = Object.assign({}, parseGlQuery(request), { companyTag: companyTag });
    const wantXlsx = new URL(request.url).searchParams.get("format") === "xlsx";
    const loaded = await loadGlPeriods(q.year, 2, companyTag);
    const catalog: string[] = [];
    const periods = loaded.periods.filter((row) => {
      if (!matchesReport(row, q.report === "all" ? "all" : q.report)) return false;
      if (catalog.indexOf(row.groupCode) < 0) catalog.push(row.groupCode);
      if (!matchesGroups(row.groupCode, q.groups)) return false;
      if (q.item && row.glNum !== q.item) return false;
      return true;
    });

    const monthSet: string[] = [];
    const groupMap: Record<string, { group: string; statement: string; desc: string; months: Record<string, number> }> = {};
    const items: string[] = [];
    const groups: string[] = [];
    const reports: string[] = [];

    for (let i = 0; i < periods.length; i++) {
      const row = periods[i];
      const key = monthKey(row.endDate);
      if (!key) continue;
      if (monthSet.indexOf(key) < 0) monthSet.push(key);
      if (groups.indexOf(row.groupCode) < 0) groups.push(row.groupCode);
      if (row.glNum && items.indexOf(row.glNum) < 0) items.push(row.glNum);
      if (row.reports && reports.indexOf(row.reports) < 0) reports.push(row.reports);
      if (!groupMap[row.groupCode]) {
        groupMap[row.groupCode] = {
          group: row.groupCode,
          statement: row.statement,
          desc: row.groupDesc,
          months: {},
        };
      }
      groupMap[row.groupCode].months[key] = (groupMap[row.groupCode].months[key] || 0) + row.amount;
    }

    const months = lastNMonths(monthSet, 24);
    const groupRows = groups.sort().map((code) => {
      const g = groupMap[code];
      const cells: { key: string; label: string; value: number; previous: number; mom: number; momPct: number }[] = [];
      for (let i = 0; i < months.length; i++) {
        const key = months[i];
        const value = (g && g.months[key]) || 0;
        const previous = i > 0 ? (g && g.months[months[i - 1]]) || 0 : value;
        const mom = value - previous;
        cells.push({
          key: key,
          label: monthLabel(key + "-01"),
          value: value,
          previous: previous,
          mom: mom,
          momPct: pctChange(value, previous),
        });
      }
      return {
        group: code,
        desc: (g && g.desc) || code,
        statement: (g && g.statement) || "Other",
        cells: cells,
      };
    });

    const payload = {
      months: months.map((key) => ({ key: key, label: monthLabel(key + "-01") })),
      rows: groupRows,
      groups: uniqueSorted(catalog),
      items: uniqueSorted(items).slice(0, 400),
      reports: reports.length ? reports : ["Income Statement", "Balance Sheet"],
      years: loaded.pair,
    };

    if (!wantXlsx) return NextResponse.json(payload);

    const columns: { key: string; label: string; format?: string }[] = [
      { key: "group", label: "GROUP" },
      { key: "statement", label: "Report" },
    ];
    for (let i = 0; i < payload.months.length; i++) {
      const label = payload.months[i].label;
      const key = payload.months[i].key;
      columns.push({ key: key + "_value", label: label + " Total", format: "money" });
      columns.push({ key: key + "_prev", label: label + " Previous", format: "money" });
      columns.push({ key: key + "_mom", label: label + " MoM", format: "money" });
      columns.push({ key: key + "_pct", label: label + " MoM %", format: "number" });
    }
    const excelRows = groupRows.map((row) => {
      const out: any = { group: row.group, statement: row.statement };
      for (let i = 0; i < row.cells.length; i++) {
        const cell = row.cells[i];
        out[cell.key + "_value"] = cell.value;
        out[cell.key + "_prev"] = cell.previous;
        out[cell.key + "_mom"] = cell.mom;
        out[cell.key + "_pct"] = cell.momPct * 100;
      }
      return out;
    });
    const buffer = buildXlsxBuffer({
      sheetName: "GL 24 Month",
      columns: columns,
      rows: excelRows,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.EXPORT_GL_RAW,
      entityType: "export",
      entityId: "gl-24-month",
      summary: "Exported gl-24-month.xlsx (" + excelRows.length + " rows)",
      after: { filename: "gl-24-month.xlsx", format: "xlsx", rowCount: excelRows.length },
    });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="gl-24-month.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
