import { GET as getExecutiveOverview } from "../../api/executive-overview/route";
import { resolveRequestSalesmanScope, salesmanScopeFromSession } from "../auth/salesmanFilter";
import {
  FAIL_CLOSED_INTERNAL_BRIEF_ACTOR,
  internalBriefRequest,
  requireBriefingInternalSecret,
  type InternalBriefActor,
} from "../auth/sessionTenant";
import { nyCalendarIso } from "../collections/aging";
import { formatDate, formatMoneyCompact } from "../format/display";
import { loggedGenericError } from "../http/publicErrorMessage";
import { absoluteAppHref } from "./appUrl";
import { loadCustomBriefEmailSections } from "./customBrief";
import { resolveSelectedScorecardIds } from "./scorecards";
import type { BriefContext, BriefSection, ComposedBrief } from "./types";

export type { ComposedBrief };

function esc(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(value: number) {
  return formatMoneyCompact(value, "$0");
}

function ledgerMoney(value: unknown) {
  if (value == null || value === "") return "Unavailable";
  const n = Number(value);
  if (!Number.isFinite(n)) return "Unavailable";
  return money(n);
}

function pctLabel(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "n/a";
  const n = Math.round(value * 1000) / 10;
  const sign = n > 0 ? "+" : "";
  return sign + n.toFixed(1) + "%";
}

function fmtDelta(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "n/a";
  const sign = value > 0 ? "+" : "";
  return sign + value.toFixed(1) + " pts";
}

function withSearch(path: string, search?: string) {
  if (!search || search === "?") return path;
  return path + (search.charAt(0) === "?" ? search : "?" + search);
}

function salesmanScopeFromActor(actor: InternalBriefActor) {
  if (actor.kind === "company") return salesmanScopeFromSession({ isMaster: true });
  return resolveRequestSalesmanScope(
    {
      isMaster: actor.isMaster,
      forceDemo: actor.forceDemo,
      userType: actor.userType,
      slsmanCodes: actor.slsmanCodes,
    },
    { sessionExpected: true }
  );
}

function snapshotRequest(ctx: BriefContext) {
  return internalBriefRequest(
    ctx.request,
    withSearch("/api/executive-overview", ctx.search),
    ctx.companyTag,
    ctx.salesmanActor
  );
}

async function loadExecSnapshot(ctx: BriefContext) {
  try {
    const res = await getExecutiveOverview(snapshotRequest(ctx));
    const data = await res.json();
    if (!res.ok || (data && data.error)) {
      return { ok: false as const, error: (data && data.error) || "Executive overview failed" };
    }
    return { ok: true as const, data: data };
  } catch (e: any) {
    return { ok: false as const, error: loggedGenericError(e, "Executive overview failed", "briefing/compose") };
  }
}

async function loadSelectedSections(ctx: BriefContext, selectedScorecardIds: string[]): Promise<BriefSection[]> {
  const entries = resolveSelectedScorecardIds(selectedScorecardIds);
  const sections: BriefSection[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    try {
      const section = await entry.getBriefSection(ctx);
      sections.push(section);
    } catch (e: any) {
      sections.push({
        title: entry.label,
        summary: loggedGenericError(e, "Could not load this scorecard.", "briefing/compose"),
        href: entry.href,
        bullets: [],
      });
    }
  }
  return sections;
}

function kpiLine(label: string, value: string) {
  return { label: label, value: value };
}

function renderKpis(data: any) {
  const ytdVs = pctLabel(data && data.ytdVsLytdPct != null ? Number(data.ytdVsLytdPct) : null);
  const fill =
    data && data.fillRate != null && Number.isFinite(Number(data.fillRate))
      ? (Number(data.fillRate) * 100).toFixed(1) + "%"
      : "n/a";
  return [
    kpiLine("YTD sales", money(Number(data && data.ytd) || 0) + " (" + ytdVs + " vs LYTD)"),
    kpiLine("Sales grade", String((data && data.gradeLetter) || "—") + " · " + fmtDelta(data && data.momDelta != null ? Number(data.momDelta) : null) + " MoM"),
    kpiLine(
      "AR",
      ledgerMoney(data && data.ar) +
        (data && data.arOverdue == null ? "" : " (" + ledgerMoney(data && data.arOverdue) + " overdue)")
    ),
    kpiLine("Working capital", ledgerMoney(data && data.workingCapital)),
    kpiLine("Fill rate", fill),
    kpiLine("Shorts", money(Number(data && data.shortValue) || 0) + " · " + String(Math.round(Number(data && data.atRiskSkus) || 0)) + " SKUs"),
  ];
}

function sectionHeadline(section: BriefSection) {
  const bits: string[] = [section.title];
  if (section.grade) bits.push(section.grade);
  if (section.score != null && Number.isFinite(Number(section.score))) {
    bits.push(Number(section.score).toFixed(1));
  }
  if (section.delta != null && Number.isFinite(Number(section.delta))) {
    bits.push(fmtDelta(Number(section.delta)));
  }
  return bits.join(" · ");
}

function renderForecastHtml(exec: any | null) {
  const groups = (exec && Array.isArray(exec.predictionGroups) && exec.predictionGroups) || [];
  const disclaimer = (exec && exec.predictDisclaimer) || "These are forecasts, not hard facts.";
  if (!groups.length) return "";
  let rows = "";
  const max = Math.min(10, groups.length);
  for (let i = 0; i < max; i++) {
    const group = groups[i];
    const item = group.items && group.items[0];
    let body = "";
    if (group.skipped) {
      body = "Skipped: " + String(group.skipReason || "unavailable");
    } else if (!item) {
      body = "No forecast signal from the current books.";
    } else {
      body =
        item.forecast +
        " Rule-based " +
        (item.confidence === "High" ? "High" : item.confidence === "Low" ? "Low" : "Medium") +
        ". " +
        (Array.isArray(item.drivers) ? item.drivers.slice(0, 2).join(" · ") : "");
    }
    const href = item && item.href ? item.href : "/executive-overview";
    rows +=
      "<tr><td style=\"padding:10px 0;border-top:1px solid #2d2240;\">" +
      "<div style=\"color:#1E90FF;font-size:10px;letter-spacing:0.12em;text-transform:uppercase;font-weight:700;margin-bottom:4px;\">Prediction</div>" +
      "<a href=\"" +
      esc(absoluteAppHref(href)) +
      "\" style=\"color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;\">" +
      esc(group.typeLabel) +
      "</a>" +
      "<div style=\"color:#9e8fb8;font-size:12px;margin-top:4px;\">" +
      esc(body) +
      "</div>" +
      (item && item.action
        ? "<div style=\"color:#e0e0e0;font-size:12px;margin-top:4px;\">" + esc(item.action) + "</div>"
        : "") +
      "</td></tr>";
  }
  return (
    "<tr><td style=\"padding-top:16px;\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#231a30;border:1px solid #2d2240;border-radius:8px;\">" +
    "<tr><td style=\"padding:16px;\">" +
    "<div style=\"font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#9e8fb8;font-weight:700;margin-bottom:4px;\">Forecasts — not facts</div>" +
    "<div style=\"color:#9e8fb8;font-size:12px;margin-bottom:8px;\">" +
    esc(disclaimer) +
    "</div>" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\">" +
    rows +
    "</table></td></tr></table></td></tr>"
  );
}

function renderForecastText(exec: any | null) {
  const groups = (exec && Array.isArray(exec.predictionGroups) && exec.predictionGroups) || [];
  if (!groups.length) return [];
  const lines: string[] = ["Forecasts — not facts"];
  if (exec && exec.predictDisclaimer) lines.push(String(exec.predictDisclaimer));
  const max = Math.min(10, groups.length);
  for (let i = 0; i < max; i++) {
    const group = groups[i];
    const item = group.items && group.items[0];
    if (group.skipped) {
      lines.push("- " + group.typeLabel + ": skipped — " + String(group.skipReason || "unavailable"));
    } else if (!item) {
      lines.push("- " + group.typeLabel + ": no forecast signal");
    } else {
      lines.push(
        "- PREDICTION · " +
          group.typeLabel +
          " · " +
          String(item.confidence || "") +
          ": " +
          item.forecast
      );
      if (item.action) lines.push("  " + item.action);
      if (item.href) lines.push("  " + absoluteAppHref(item.href));
    }
  }
  return lines;
}

function renderHtml(opts: {
  asOf: string;
  exec: any | null;
  execError: string | null;
  sections: BriefSection[];
}) {
  const briefHref = absoluteAppHref("/executive-overview");
  const kpis = opts.exec ? renderKpis(opts.exec) : [];
  const exceptions = (opts.exec && opts.exec.exceptions) || [];
  const mikeBrief = (opts.exec && opts.exec.mikeBrief) || {};
  let kpiRows = "";
  for (let i = 0; i < kpis.length; i++) {
    kpiRows +=
      "<tr><td style=\"padding:6px 0;color:#9e8fb8;font-size:12px;\">" +
      esc(kpis[i].label) +
      "</td><td style=\"padding:6px 0;color:#ffffff;font-size:13px;text-align:right;\">" +
      esc(kpis[i].value) +
      "</td></tr>";
  }
  let exceptionRows = "";
  const topN = Math.min(7, exceptions.length);
  for (let i = 0; i < topN; i++) {
    const row = exceptions[i];
    const severity = String(row.severityLabel || "").toUpperCase();
    const metric = row.metric ? String(row.metric) : "";
    const why = row.why ? String(row.why) : String(row.detail || "");
    exceptionRows +=
      "<tr><td style=\"padding:10px 0;border-top:1px solid #2d2240;\">" +
      (severity
        ? "<div style=\"color:#1E90FF;font-size:10px;letter-spacing:0.12em;text-transform:uppercase;font-weight:700;margin-bottom:4px;\">" +
          esc(severity) +
          "</div>"
        : "") +
      "<a href=\"" +
      esc(absoluteAppHref(row.href || "/executive-overview")) +
      "\" style=\"color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;\">" +
      esc(row.title) +
      "</a>" +
      (metric
        ? "<div style=\"color:#ffffff;font-size:13px;margin-top:4px;\">" + esc(metric) + "</div>"
        : "") +
      "<div style=\"color:#9e8fb8;font-size:12px;margin-top:4px;\">" +
      esc(why) +
      "</div></td></tr>";
  }
  if (!opts.exec) {
    exceptionRows =
      "<tr><td style=\"padding:8px 0;color:#9e8fb8;font-size:13px;\">" +
      esc(opts.execError || "Executive snapshot unavailable.") +
      "</td></tr>";
  } else if (!exceptions.length) {
    exceptionRows =
      "<tr><td style=\"padding:8px 0;color:#9e8fb8;font-size:13px;\">Nothing flashing on the exception list.</td></tr>";
  }

  let sectionHtml = "";
  for (let i = 0; i < opts.sections.length; i++) {
    const section = opts.sections[i];
    let bullets = "";
    for (let b = 0; b < section.bullets.length; b++) {
      bullets +=
        "<li style=\"margin:0 0 6px 0;color:#e0e0e0;font-size:13px;line-height:1.4;\">" +
        esc(section.bullets[b]) +
        "</li>";
    }
    sectionHtml +=
      "<tr><td style=\"padding:16px 0 0 0;\">" +
      "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#231a30;border:1px solid #2d2240;border-radius:8px;\">" +
      "<tr><td style=\"padding:16px;\">" +
      "<a href=\"" +
      esc(absoluteAppHref(section.href)) +
      "\" style=\"color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;\">" +
      esc(sectionHeadline(section)) +
      "</a>" +
      "<div style=\"color:#9e8fb8;font-size:13px;margin-top:8px;line-height:1.45;\">" +
      esc(section.summary) +
      "</div>" +
      (bullets
        ? "<ul style=\"margin:12px 0 0 18px;padding:0;\">" + bullets + "</ul>"
        : "") +
      "<div style=\"margin-top:12px;\"><a href=\"" +
      esc(absoluteAppHref(section.href)) +
      "\" style=\"color:#1E90FF;font-size:12px;text-decoration:none;font-weight:600;\">Open scorecard →</a></div>" +
      "</td></tr></table></td></tr>";
  }

  const mikeHeadline =
    (mikeBrief && mikeBrief.headline) ||
    (opts.exec && opts.exec.mikeSays) ||
    "Mike is still looking at the books.";
  const drivers = (mikeBrief && Array.isArray(mikeBrief.drivers) && mikeBrief.drivers) || [];
  const actions = (mikeBrief && Array.isArray(mikeBrief.actions) && mikeBrief.actions) || [];
  let driverHtml = "";
  if (drivers.length) {
    driverHtml +=
      "<div style=\"color:#9e8fb8;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;font-weight:700;margin:14px 0 6px 0;\">What's driving it</div><ul style=\"margin:0;padding:0 0 0 18px;\">";
    for (let i = 0; i < drivers.length; i++) {
      driverHtml +=
        "<li style=\"margin:0 0 6px 0;color:#e0e0e0;font-size:13px;line-height:1.4;\">" + esc(drivers[i]) + "</li>";
    }
    driverHtml += "</ul>";
  }
  let actionHtml = "";
  if (actions.length) {
    actionHtml +=
      "<div style=\"color:#9e8fb8;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;font-weight:700;margin:14px 0 6px 0;\">Do this morning</div><ol style=\"margin:0;padding:0 0 0 18px;\">";
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      const label = typeof action === "string" ? action : action.label;
      const href = typeof action === "string" ? "" : action.href;
      actionHtml +=
        "<li style=\"margin:0 0 6px 0;color:#e0e0e0;font-size:13px;line-height:1.4;\">" +
        (href
          ? "<a href=\"" +
            esc(absoluteAppHref(href)) +
            "\" style=\"color:#ffffff;text-decoration:none;\">" +
            esc(label) +
            "</a>"
          : esc(label)) +
        "</li>";
    }
    actionHtml += "</ol>";
  }

  return (
    "<!DOCTYPE html><html><body style=\"margin:0;padding:0;background:#1a1024;color:#e0e0e0;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#1a1024;\">" +
    "<tr><td style=\"padding:24px 12px;\">" +
    "<table role=\"presentation\" width=\"640\" align=\"center\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:640px;margin:0 auto;\">" +
    "<tr><td style=\"padding-bottom:16px;\">" +
    "<div style=\"font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#1E90FF;font-weight:700;\">Morning Brief</div>" +
    "<div style=\"font-size:22px;color:#ffffff;font-weight:700;margin-top:6px;\">As of " +
    esc(formatDate(opts.asOf)) +
    "</div>" +
    "<div style=\"margin-top:12px;\"><a href=\"" +
    esc(briefHref) +
    "\" style=\"display:inline-block;background:#1E90FF;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;padding:10px 14px;border-radius:6px;\">Open Morning Brief →</a></div>" +
    "</td></tr>" +
    "<tr><td style=\"padding:16px;background:#231a30;border:1px solid #1E90FF66;border-radius:8px;\">" +
    "<div style=\"font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#1E90FF;font-weight:700;\">Mike Says</div>" +
    (mikeBrief && mikeBrief.health
      ? "<div style=\"margin-top:10px;color:#ffffff;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;font-weight:700;\">" +
        esc(mikeBrief.health) +
        "</div>"
      : "") +
    "<div style=\"color:#ffffff;font-size:15px;line-height:1.5;margin-top:10px;\">" +
    esc(mikeHeadline) +
    "</div>" +
    driverHtml +
    actionHtml +
    "</td></tr>" +
    "<tr><td style=\"padding-top:16px;\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#231a30;border:1px solid #2d2240;border-radius:8px;\">" +
    "<tr><td style=\"padding:16px;\">" +
    "<div style=\"font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#9e8fb8;font-weight:700;margin-bottom:8px;\">Position</div>" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\">" +
    kpiRows +
    "</table></td></tr></table></td></tr>" +
    "<tr><td style=\"padding-top:16px;\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#231a30;border:1px solid #2d2240;border-radius:8px;\">" +
    "<tr><td style=\"padding:16px;\">" +
    "<div style=\"font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#9e8fb8;font-weight:700;margin-bottom:4px;\">Needs attention</div>" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\">" +
    exceptionRows +
    "</table></td></tr></table></td></tr>" +
    renderForecastHtml(opts.exec) +
    sectionHtml +
    "<tr><td style=\"padding-top:20px;color:#9e8fb8;font-size:11px;\">Ask Mike BI · scheduled from Briefing settings</td></tr>" +
    "</table></td></tr></table></body></html>"
  );
}

function renderText(opts: {
  asOf: string;
  exec: any | null;
  execError: string | null;
  sections: BriefSection[];
}) {
  const lines: string[] = [];
  lines.push("Morning Brief · " + formatDate(opts.asOf));
  lines.push("Open Morning Brief: " + absoluteAppHref("/executive-overview"));
  lines.push("");
  if (opts.exec) {
    const mikeBrief = opts.exec.mikeBrief || {};
    lines.push("Mike Says");
    if (mikeBrief.health) lines.push(String(mikeBrief.health));
    lines.push(String(mikeBrief.headline || opts.exec.mikeSays || "Mike is still looking at the books."));
    const drivers = Array.isArray(mikeBrief.drivers) ? mikeBrief.drivers : [];
    if (drivers.length) {
      lines.push("Drivers");
      for (let i = 0; i < drivers.length; i++) lines.push("- " + drivers[i]);
    }
    const actions = Array.isArray(mikeBrief.actions) ? mikeBrief.actions : [];
    if (actions.length) {
      lines.push("Actions");
      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        const label = typeof action === "string" ? action : action.label;
        lines.push(String(i + 1) + ") " + label);
        if (action && action.href) lines.push("   " + absoluteAppHref(action.href));
      }
    }
    lines.push("");
    lines.push("Position");
    const kpis = renderKpis(opts.exec);
    for (let i = 0; i < kpis.length; i++) {
      lines.push("- " + kpis[i].label + ": " + kpis[i].value);
    }
    lines.push("");
    lines.push("Needs attention");
    const exceptions = opts.exec.exceptions || [];
    if (!exceptions.length) {
      lines.push("- Nothing flashing on the exception list.");
    } else {
      const topN = Math.min(7, exceptions.length);
      for (let i = 0; i < topN; i++) {
        const row = exceptions[i];
        const severity = row.severityLabel ? String(row.severityLabel).toUpperCase() + " · " : "";
        lines.push("- " + severity + row.title + ": " + (row.metric || row.detail));
        if (row.why) lines.push("  " + row.why);
        if (row.href) lines.push("  " + absoluteAppHref(row.href));
      }
    }
    const forecastLines = renderForecastText(opts.exec);
    if (forecastLines.length) {
      lines.push("");
      for (let i = 0; i < forecastLines.length; i++) lines.push(forecastLines[i]);
    }
  } else {
    lines.push("Executive snapshot unavailable: " + (opts.execError || "unknown error"));
  }
  for (let i = 0; i < opts.sections.length; i++) {
    const section = opts.sections[i];
    lines.push("");
    lines.push(sectionHeadline(section));
    lines.push(section.summary);
    for (let b = 0; b < section.bullets.length; b++) {
      lines.push("- " + section.bullets[b]);
    }
    lines.push("Open: " + absoluteAppHref(section.href));
  }
  return lines.join("\n");
}

export async function composeMorningBrief(opts: {
  request: Request;
  selectedScorecardIds: string[];
  companyTag: string;
  search?: string;
  tenantId?: string;
  customBriefEnabled?: boolean;
  customBriefPromptIds?: string[];
  customBriefUserId?: string | null;
  salesmanActor?: InternalBriefActor | null;
}): Promise<ComposedBrief> {
  requireBriefingInternalSecret();
  const companyTag = String(opts.companyTag || "").trim();
  if (!companyTag) {
    throw new Error("Select a tenant");
  }
  const salesmanActor = opts.salesmanActor || FAIL_CLOSED_INTERNAL_BRIEF_ACTOR;
  const ctx: BriefContext = {
    request: opts.request,
    companyTag: companyTag,
    search: opts.search,
    salesmanActor: salesmanActor,
  };
  const exec = await loadExecSnapshot(ctx);
  const sections = await loadSelectedSections(ctx, opts.selectedScorecardIds);
  let customSections: BriefSection[] = [];
  try {
    customSections = await loadCustomBriefEmailSections({
      request: opts.request,
      companyTag: companyTag,
      tenantId: String(opts.tenantId || "").trim(),
      enabled: opts.customBriefEnabled === true && !!opts.tenantId,
      ownerUserId: opts.customBriefUserId || null,
      promptIds: opts.customBriefPromptIds || [],
      isMaster: salesmanActor.kind === "company" || !!salesmanActor.isMaster,
      salesmanScope: salesmanScopeFromActor(salesmanActor),
    });
  } catch {
    customSections = [];
  }
  for (let i = 0; i < customSections.length; i++) sections.push(customSections[i]);
  const asOf =
    exec.ok && exec.data && exec.data.windows && exec.data.windows.asOf
      ? String(exec.data.windows.asOf)
      : nyCalendarIso();
  const gradeLetter = exec.ok && exec.data && exec.data.gradeLetter ? String(exec.data.gradeLetter) : "";
  const exceptionCount =
    exec.ok && exec.data && Array.isArray(exec.data.exceptions) ? exec.data.exceptions.length : 0;
  const tailBits: string[] = [];
  if (gradeLetter) tailBits.push("Sales " + gradeLetter);
  if (exceptionCount) tailBits.push(String(exceptionCount) + " exception" + (exceptionCount === 1 ? "" : "s"));
  const subject = "Morning Brief · " + formatDate(asOf) + (tailBits.length ? " · " + tailBits.join(" · ") : " · snapshot");
  const payload = {
    asOf: asOf,
    exec: exec.ok ? exec.data : null,
    execError: exec.ok ? null : exec.error,
    sections: sections,
  };
  return {
    subject: subject,
    html: renderHtml(payload),
    text: renderText(payload),
    asOf: asOf,
    sections: sections,
    exec: payload.exec,
    execError: payload.execError,
  };
}
