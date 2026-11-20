import { headersWithoutInternalBriefSecret } from "../auth/sessionTenant";
import { getSql } from "../db";
import { dashHref } from "../dashHref";
import { loadLateInbound, loadVendors } from "../purchasingLib";
import { parsePurchasingQuery } from "../purchasingQuery";
import { loadPoSchema, qi, runSql, sqlDate, sqlText } from "../purchasingSchema";
import { ytdLytdWindow } from "../years";
import { makePrediction } from "./format";
import { dateLabel, daysLabel, limitPredictions, moneyLabel, pctLabel, supplierRiskScore } from "./rules";
import { NO_RECEIPT_DATA_DETAIL, NO_RECEIPT_DATA_LOADED, receiptFeedFlagLoaded } from "../receiptFeed";
import type { Prediction, PredictContext } from "./types";
import { resolveScopedTenantTags, scopeTagOpts } from "../tenantScopeQuery";

function href(ctx: PredictContext, path: string, extra?: Record<string, string>) {
  return dashHref(
    path,
    { year: ctx.year, month: ctx.month, salesman: ctx.salesman, branch: ctx.branch, productLine: ctx.productLine, priceGroup: ctx.priceGroup },
    extra
  );
}

function predictRequest(ctx: PredictContext) {
  const params = new URLSearchParams();
  if (ctx.year && ctx.year !== "all") params.set("year", ctx.year);
  if (ctx.month && ctx.month !== "all") params.set("month", ctx.month);
  if (ctx.branch && ctx.branch !== "all") params.set("branch", ctx.branch);
  const qs = params.toString();
  return new Request("http://predict.local/api/purchasing/overview" + (qs ? "?" + qs : ""), {
    headers: headersWithoutInternalBriefSecret(ctx.request.headers),
    method: "GET",
  });
}

export type VendorLeadMap = Record<string, number>;

export type PurchasingPredictBundle = {
  late: Awaited<ReturnType<typeof loadLateInbound>>;
  vendors: Awaited<ReturnType<typeof loadVendors>>;
  fillByVendor: Record<string, number>;
  onTimeByVendor: Record<string, number>;
  leadByVendor: VendorLeadMap;
  receiptFeedLoaded?: boolean;
};

export async function loadPurchasingPredictBundle(ctx: PredictContext): Promise<PurchasingPredictBundle> {
  const q = Object.assign({}, parsePurchasingQuery(predictRequest(ctx)), {
    companyTag: ctx.companyTag,
    tenantScope: ctx.tenantScope,
    tenantTags: ctx.tenantTags,
  });
  const [late, vendors, fillByVendor, onTimeByVendor] = await Promise.all([
    loadLateInbound(q),
    loadVendors(q),
    loadInvoiceFillByVendor(ctx),
    loadReceiptOnTimeByVendor(ctx),
  ]);
  const leadByVendor: VendorLeadMap = {};
  const rows = (vendors && vendors.rows) || [];
  for (let i = 0; i < rows.length; i++) {
    const name = String(rows[i].vendor || "").trim().toLowerCase();
    const lead = Number(rows[i].avgLeadDays);
    if (name && Number.isFinite(lead) && lead > 0) leadByVendor[name] = lead;
  }
  const receiptFeedLoaded = receiptFeedFlagLoaded(vendors && vendors.receiptFeedLoaded);
  return {
    late: late,
    vendors: vendors,
    fillByVendor: fillByVendor,
    onTimeByVendor: receiptFeedLoaded ? onTimeByVendor : {},
    leadByVendor: leadByVendor,
    receiptFeedLoaded: receiptFeedLoaded,
  };
}

async function loadInvoiceFillByVendor(ctx: PredictContext): Promise<Record<string, number>> {
  const sql = getSql();
  const yearRaw = ctx.year && ctx.year !== "all" ? parseInt(ctx.year, 10) : NaN;
  const monthRaw = ctx.month && ctx.month !== "all" ? parseInt(ctx.month, 10) : NaN;
  const w = ytdLytdWindow(
    Number.isInteger(yearRaw) ? yearRaw : null,
    Number.isInteger(monthRaw) ? monthRaw : null
  );
  const companyTag = ctx.companyTag;
  const tenantTags = resolveScopedTenantTags(scopeTagOpts(ctx));
  const rows = await sql`
    SELECT
      x.vendor,
      CASE WHEN x.orig_qty > 0 THEN (1 - LEAST(x.bo_qty, x.orig_qty) / x.orig_qty) ELSE NULL END as fill
    FROM (
      SELECT
        COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') as vendor,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as orig_qty,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as bo_qty
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date
      GROUP BY 1
    ) x
    WHERE x.orig_qty >= 20
    ORDER BY x.orig_qty DESC
    LIMIT 80
  `;
  const map: Record<string, number> = {};
  for (let i = 0; i < rows.length; i++) {
    const name = String(rows[i].vendor || "").trim().toLowerCase();
    const fill = Number(rows[i].fill);
    if (name && Number.isFinite(fill)) map[name] = fill;
  }
  return map;
}

async function loadReceiptOnTimeByVendor(ctx: PredictContext): Promise<Record<string, number>> {
  try {
    const schema = await loadPoSchema();
    if (!schema.hasHeader || !schema.hasReceipts) return {};
    const recDate = schema.r.recDate ? "r." + qi(schema.r.recDate) : null;
    const recPo = schema.r.poNum ? "r." + qi(schema.r.poNum) : null;
    const hPo = schema.h.poNum ? "h." + qi(schema.h.poNum) : null;
    const req = schema.h.reqDate ? "h." + qi(schema.h.reqDate) : null;
    const est = schema.h.estDel ? "h." + qi(schema.h.estDel) : null;
    const vendor = schema.h.vendor
      ? sqlText("h." + qi(schema.h.vendor), "Unknown")
      : schema.h.vendorNum
        ? sqlText("h." + qi(schema.h.vendorNum), "Unknown")
        : null;
    const dueCol = req || est;
    if (!recDate || !recPo || !hPo || !vendor || !dueCol) return {};
    const due = req && est ? "COALESCE(" + sqlDate(req) + ", " + sqlDate(est) + ")" : sqlDate(dueCol);
    const tags = resolveScopedTenantTags(scopeTagOpts(ctx));
    const tenant =
      " AND TRIM(h.tenant_id::text) = ANY($1::text[]) AND TRIM(r.tenant_id::text) = ANY($1::text[])";
    const rows = await runSql(
      "SELECT x.vendor as vendor, CASE WHEN x.n > 0 THEN x.on_time / x.n ELSE NULL END as on_time FROM (" +
        " SELECT " +
        vendor +
        " as vendor, SUM(CASE WHEN x.first_rec <= x.due THEN 1 ELSE 0 END)::numeric as on_time, COUNT(*)::numeric as n FROM (" +
        " SELECT " +
        vendor +
        " as vendor, MIN(" +
        sqlDate(recDate) +
        ") as first_rec, " +
        due +
        " as due FROM public.nte_po_h h INNER JOIN public.nte_po_receipts r ON TRIM((" +
        recPo +
        ")::text) = TRIM((" +
        hPo +
        ")::text) WHERE " +
        due +
        " IS NOT NULL" +
        tenant +
        " GROUP BY " +
        vendor +
        ", " +
        hPo +
        ", " +
        due +
        ") x GROUP BY 1) x WHERE x.n >= 3",
      [tags]
    );
    const map: Record<string, number> = {};
    for (let i = 0; i < rows.length; i++) {
      const name = String(rows[i].vendor || "").trim().toLowerCase();
      const onTime = Number(rows[i].on_time);
      if (name && Number.isFinite(onTime)) map[name] = onTime;
    }
    return map;
  } catch {
    return {};
  }
}

function lateInboundForecast(matching: number, totals: any) {
  const past = Number(totals && totals.pastPromise) || 0;
  const aged = Number(totals && totals.agedNoDue) || 0;
  if (past > 0 && aged > 0) {
    return (
      String(past) +
      " open POs are past promise and " +
      String(aged) +
      " are aged 14+ days with no promise date. Inbound risk stays elevated if those do not move in."
    );
  }
  if (aged > 0 && past === 0) {
    return (
      String(aged) +
      " open POs are aged 14+ days with no promise date. That is age, not a confirmed missed date."
    );
  }
  return String(matching) + " open POs are already past promise — inbound risk stays elevated if those dates do not move in.";
}

function lateInboundDriver(matching: number, totals: any) {
  const past = Number(totals && totals.pastPromise) || 0;
  const aged = Number(totals && totals.agedNoDue) || 0;
  if (past > 0 || aged > 0) return String(past) + " past promise, " + String(aged) + " aged 14+ days with no promise date";
  return String(matching) + " still-open POs past request/promise (or aged 14+ days)";
}

export function predictLatePos(ctx: PredictContext, bundle: PurchasingPredictBundle): Prediction[] {
  const rows = (bundle.late && bundle.late.rows) || [];
  const out: Prediction[] = [];
  const matching = bundle.late && bundle.late.totals ? Number(bundle.late.totals.matching) || rows.length : rows.length;
  const openValue = bundle.late && bundle.late.totals ? Number(bundle.late.totals.openValue) || 0 : 0;
  if (matching > 0) {
    let score = 62 + Math.min(18, matching);
    if (openValue >= 25000) score += 10;
    out.push(
      makePrediction({
        type: "late_po",
        typeLabel: "Late PO / inbound risk",
        subjectKey: "rollup",
        title: "Forecast inbound risk · " + String(matching) + " late open POs",
        forecast: lateInboundForecast(matching, bundle.late && bundle.late.totals),
        confidencePct: score,
        drivers: [
          lateInboundDriver(matching, bundle.late && bundle.late.totals),
          openValue ? "Open value on the late list " + moneyLabel(openValue) : "Open value is not available on this book",
          bundle.late && bundle.late.ruleNote ? String(bundle.late.ruleNote).split(" TODO")[0] : "Late inbound rule from Purchasing",
        ],
        action: "Work Purchasing late inbound — expedite or reset promise dates.",
        href: href(ctx, "/purchasing-dash/late-inbound"),
        subject: { kind: "po-set", key: "late", name: "Late inbound" },
        metrics: { matching: matching, openValue: openValue },
      })
    );
  }
  for (let i = 0; i < rows.length && i < 5; i++) {
    const row = rows[i];
    const po = String(row.poNum || "").trim();
    if (!po) continue;
    const age = Number(row.ageDays) || 0;
    let score = 60;
    if (age >= 21) score += 12;
    if (Number(row.openValue) >= 5000) score += 8;
    out.push(
      makePrediction({
        type: "late_po",
        typeLabel: "Late PO / inbound risk",
        subjectKey: po,
        title: "Forecast late inbound · PO " + po,
        forecast:
          "PO " +
          po +
          " (" +
          String(row.vendor || "vendor") +
          ") is forecast to keep missing the dock if it stays open past " +
          dateLabel(row.dueDate, "promise") +
          ".",
        confidencePct: score,
        drivers: [
          "Vendor " + String(row.vendor || "Unknown"),
          row.dueDate ? "Due " + dateLabel(row.dueDate) : "Aged " + daysLabel(age) + " from PO date",
          row.openValue != null ? "Open " + moneyLabel(Number(row.openValue) || 0) : "Open $ not mapped",
          row.products ? "Open lines " + String(row.products) : "Header-level late PO",
        ],
        action: "Open this late PO and expedite or split the receipt.",
        href: href(ctx, "/purchasing-dash/late-inbound", { po: po }),
        subject: { kind: "po", key: po, name: po },
        metrics: {
          ageDays: age,
          openValue: row.openValue == null ? null : Number(row.openValue) || 0,
          dueDate: row.dueDate || null,
        },
      })
    );
  }
  return limitPredictions(out);
}

export function predictSupplierReliability(
  ctx: PredictContext,
  bundle: PurchasingPredictBundle
): Prediction[] {
  const rows = (bundle.vendors && bundle.vendors.rows) || [];
  const out: Prediction[] = [];
  let scanned = 0;
  let insufficientVendors = 0;
  let maxSample = 0;
  const calculatedAt = new Date().toISOString();
  const minSample = { required: 3, actual: 0, unit: "open POs or completed lines" };
  const receiptFeedLoaded = receiptFeedFlagLoaded(bundle.receiptFeedLoaded);
  if (!receiptFeedLoaded) {
    out.push(
      makePrediction({
        type: "supplier_reliability",
        typeLabel: "Supplier reliability",
        subjectKey: "no-receipt-data",
        title: "Supplier reliability · " + NO_RECEIPT_DATA_LOADED.toLowerCase(),
        forecast: NO_RECEIPT_DATA_DETAIL,
        confidencePct: 0,
        drivers: [NO_RECEIPT_DATA_LOADED],
        action: "Open Import Health and confirm the receipt feed before scoring vendor reliability.",
        href: href(ctx, "/settings/freshness"),
        subject: { kind: "vendor-set", key: "no-receipt-data", name: "Supplier reliability" },
        method: "rules",
        insufficientData: true,
        calculatedAt: calculatedAt,
        minSample: minSample,
        dataUsed: [NO_RECEIPT_DATA_LOADED],
        confidenceReason: NO_RECEIPT_DATA_LOADED,
      })
    );
    return limitPredictions(out);
  }
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const vendor = String(row.vendor || "").trim();
    if (!vendor) continue;
    scanned += 1;
    const key = vendor.toLowerCase();
    const risk = supplierRiskScore({
      openCount: Number(row.openCount) || 0,
      overdueOpens: row.overdueOpens == null ? null : Number(row.overdueOpens),
      allowReceiptOnTimeProxy: receiptFeedLoaded,
      pctComplete: row.pctComplete == null ? null : Number(row.pctComplete),
      fillPct: bundle.fillByVendor[key] == null ? null : bundle.fillByVendor[key],
      onTimePct: bundle.onTimeByVendor[key] == null ? null : bundle.onTimeByVendor[key],
      completedCount: row.completeCount == null ? Number(row.completedCount) || 0 : Number(row.completeCount),
      lineCount: row.lineCount == null ? null : Number(row.lineCount),
    });
    if (risk.sampleActual > maxSample) maxSample = risk.sampleActual;
    if (risk.insufficient) {
      insufficientVendors += 1;
      continue;
    }
    if (risk.score < 50) continue;
    const drivers: string[] = [];
    if (row.overdueOpens != null) {
      drivers.push(
        String(row.overdueOpens) +
          " overdue open POs of " +
          String(row.openCount || 0) +
          " open (" +
          pctLabel(risk.overdueShare, 0) +
          ")"
      );
    }
    if (risk.onTime != null) {
      drivers.push("On-time receipt/promise " + pctLabel(risk.onTime, 0) + " (when dates exist)");
    }
    if (risk.fill != null) {
      drivers.push(
        (bundle.fillByVendor[key] != null ? "Invoice fill (1 − BO/ordered) " : "PO line complete ") +
          pctLabel(risk.fill, 0)
      );
    }
    if (receiptFeedLoaded && row.avgLeadDays != null) {
      drivers.push("Avg PO→receipt lead " + daysLabel(Number(row.avgLeadDays)));
    }
    if (!drivers.length) continue;

    out.push(
      makePrediction({
        type: "supplier_reliability",
        typeLabel: "Supplier reliability",
        subjectKey: vendor,
        title: "Forecast supplier risk · " + vendor,
        forecast:
          vendor +
          " looks unreliable on inbound timing/fill if recent PO and invoice fill patterns hold.",
        confidencePct: risk.score,
        drivers: drivers,
        action: "Open Vendor 360 and reset stocking or dual-source.",
        href: href(ctx, "/mikes-360/vendor", { vendor: vendor }),
        subject: { kind: "vendor", key: vendor, name: vendor },
        method: "rules",
        calculatedAt: calculatedAt,
        minSample: {
          required: risk.sampleRequired,
          actual: risk.sampleActual,
          unit: "open POs or completed lines",
        },
        dataUsed: drivers.concat([
          String(row.openCount || 0) + " open POs",
          String(risk.completedCount || 0) + " completed lines",
        ]),
        confidenceReason: risk.confidenceReason || undefined,
        metrics: {
          openCount: Number(row.openCount) || 0,
          overdueOpens: row.overdueOpens == null ? null : Number(row.overdueOpens),
          pctComplete: row.pctComplete == null ? null : Number(row.pctComplete),
          completeCount: risk.completedCount,
          lineCount: risk.lineCount,
          fill: risk.fill,
          onTime: risk.onTime,
        },
      })
    );
  }
  if (!out.length && scanned > 0 && insufficientVendors === scanned) {
    minSample.actual = maxSample;
    out.push(
      makePrediction({
        type: "supplier_reliability",
        typeLabel: "Supplier reliability",
        subjectKey: "insufficient",
        title: "Supplier reliability · insufficient data",
        forecast:
          "Not enough open POs or completed lines to score supplier reliability. This is not a medium-confidence forecast.",
        confidencePct: 0,
        drivers: [
          "Vendors scanned: " + String(scanned),
          "Largest sample: " + String(maxSample) + " open POs + completed lines",
          "Minimum required: " + String(minSample.required),
        ],
        action: "Open Purchasing vendors after more receipts post.",
        href: href(ctx, "/purchasing-dash/vendors"),
        subject: { kind: "vendor-set", key: "insufficient", name: "Supplier reliability" },
        method: "rules",
        insufficientData: true,
        calculatedAt: calculatedAt,
        minSample: minSample,
        dataUsed: ["Open PO counts", "Completed PO lines", "Invoice fill", "On-time receipts"],
        metrics: { scanned: scanned, maxSample: maxSample },
      })
    );
  }
  return limitPredictions(out);
}
