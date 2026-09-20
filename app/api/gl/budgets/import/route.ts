import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../../lib/auth/sessionTenant";
import {
  collapseValidRows,
  emptyMapping,
  guessMapping,
  mapCsvRows,
  mappingReady,
  parseCsv,
} from "../../../../lib/glBudget/csv";
import { GL_BUDGET_STATUSES, type GlBudgetImportMapping, type GlBudgetStatus } from "../../../../lib/glBudget/types";
import { parseBudgetPrefs } from "../../../../lib/glBudget/prefs";
import { auditActorFromTenant, auditGlBudgetsImport } from "../../../../lib/audit";
import { findOrCreateBudget, listGlBudgets, loadGlCatalog, upsertBudgetLines } from "../../../../lib/glBudget/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_ROWS = 8000;

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function readMapping(raw: any): GlBudgetImportMapping {
  const base = emptyMapping();
  if (!raw || typeof raw !== "object") return base;
  base.budgetName = str(raw.budgetName);
  base.fiscalYear = str(raw.fiscalYear);
  base.glNum = str(raw.glNum);
  base.groupCode = str(raw.groupCode);
  base.field = str(raw.field);
  const kind = str(raw.fieldKind);
  base.fieldKind = kind === "account" || kind === "group" ? kind : "auto";
  base.glDesc = str(raw.glDesc);
  base.period = str(raw.period);
  base.amount = str(raw.amount);
  return base;
}

export async function GET() {
  const scoped = await requireApiSessionTenant();
  if (!scoped.ok) return scoped.response;
  try {
    const [budgets, catalog] = await Promise.all([
      listGlBudgets(scoped.tenant.tenantId),
      loadGlCatalog(scoped.tenant.tenantCompanyTag),
    ]);
    return NextResponse.json({
      budgets: budgets,
      catalog: {
        accounts: catalog.accounts.map(function (a) {
          return a.glNum;
        }),
        accountRows: catalog.accounts.slice(0, 400),
        groups: catalog.groups.map(function (g) {
          return g.code;
        }),
        groupRows: catalog.groups,
        years: catalog.years,
      },
      mappingHints: {
        budgetName: "Budget header name (or pick an existing budget in the UI)",
        field: "GL account (nte_glb.gl_num / api glNum) or group/dimension (nte_glb.group / api groupCode)",
        period: "Fiscal period 1-12, matching nte_glb per01_end_bal..per12_end_bal",
        amount: "Period amount; compared to /api/gl amount (IS activity, BS ending balance)",
        versionKind: "Optional Coder 1 hook: original | revised | forecast (body.versionKind). Does not invent GL numbers.",
        scope: "Optional Coder 1 hook: { kind: company|branch|dept|account, branch, dept, account } from catalog.",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load import catalog" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const scoped = await requireApiSessionTenant();
  if (!scoped.ok) return scoped.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const csvText = String(body.csvText || body.csv || "");
    if (!csvText.trim()) {
      return NextResponse.json({ error: "CSV text is required" }, { status: 400 });
    }
    const table = parseCsv(csvText);
    if (!table.headers.length) {
      return NextResponse.json({ error: "CSV has no header row" }, { status: 400 });
    }
    if (table.rows.length > MAX_ROWS) {
      return NextResponse.json({ error: "CSV has more than " + MAX_ROWS + " data rows" }, { status: 400 });
    }

    const incoming = readMapping(body.mapping);
    const guessed = guessMapping(table.headers);
    const mapping: GlBudgetImportMapping = {
      budgetName: incoming.budgetName || guessed.budgetName,
      fiscalYear: incoming.fiscalYear || guessed.fiscalYear,
      glNum: incoming.glNum || guessed.glNum,
      groupCode: incoming.groupCode || guessed.groupCode,
      field: incoming.field || guessed.field,
      fieldKind: incoming.fieldKind || "auto",
      glDesc: incoming.glDesc || guessed.glDesc,
      period: incoming.period || guessed.period,
      amount: incoming.amount || guessed.amount,
    };
    const targetBudgetId = str(body.budgetId);
    const fallbackName = str(body.budgetName);
    const fallbackYear = str(body.fiscalYear);
    const action = str(body.action || "preview");
    const catalog = await loadGlCatalog(scoped.tenant.tenantCompanyTag);
    const accountNums = catalog.accounts.map(function (a) {
      return a.glNum;
    });
    const groupCodes = catalog.groups.map(function (g) {
      return g.code;
    });

    const preview = mapCsvRows(table, mapping, {
      fallbackBudgetName: fallbackName,
      fallbackFiscalYear: fallbackYear,
      catalog: { accounts: accountNums, groups: groupCodes },
    });

    if (action !== "commit") {
      return NextResponse.json({
        ok: true,
        action: "preview",
        headers: table.headers,
        guessedMapping: guessMapping(table.headers),
        mapping: mapping,
        mappingReady: mappingReady(mapping, !!fallbackName || !!targetBudgetId, !!fallbackYear),
        preview: {
          errorCount: preview.errorCount,
          warningCount: preview.warningCount,
          validCount: preview.validCount,
          totalRows: preview.rows.length,
          rows: preview.rows.slice(0, 100),
        },
      });
    }

    if (!mappingReady(mapping, !!fallbackName || !!targetBudgetId, !!fallbackYear)) {
      return NextResponse.json({ error: "Map budget, field (account or group), period, and amount before importing" }, { status: 400 });
    }
    if (!preview.validCount) {
      return NextResponse.json({ error: "No valid rows to import", preview: { errorCount: preview.errorCount, rows: preview.rows.slice(0, 50) } }, { status: 400 });
    }
    if (targetBudgetId && preview.errorCount) {
      return NextResponse.json({ error: "Fix row errors before importing into an existing budget", preview: { errorCount: preview.errorCount, rows: preview.rows.filter(function (r) { return r.errors.length; }).slice(0, 50) } }, { status: 400 });
    }

    const collapsed = collapseValidRows(preview);
    const groups: Record<string, typeof collapsed> = {};
    const order: string[] = [];
    for (let i = 0; i < collapsed.length; i++) {
      const row = collapsed[i];
      const name = targetBudgetId ? fallbackName || row.budgetName : row.budgetName;
      const year = targetBudgetId ? fallbackYear || row.fiscalYear : row.fiscalYear;
      const key = targetBudgetId || name.toLowerCase() + "|" + year;
      if (!groups[key]) {
        groups[key] = [];
        order.push(key);
      }
      groups[key].push(row);
    }

    const statusRaw = str(body.status || "draft");
    let status: GlBudgetStatus = "draft";
    for (let i = 0; i < GL_BUDGET_STATUSES.length; i++) {
      if (GL_BUDGET_STATUSES[i] === statusRaw) status = GL_BUDGET_STATUSES[i];
    }
    const prefs = parseBudgetPrefs(body, scoped.tenant.tenantCompanyTag);
    if (prefs.scope.kind === "company" && !prefs.scope.company) {
      prefs.scope.company = scoped.tenant.tenantCompanyTag;
    }

    const imported: { budgetId: string; name: string; fiscalYear: string; upserted: number }[] = [];
    for (let i = 0; i < order.length; i++) {
      const key = order[i];
      const rows = groups[key];
      const first = rows[0];
      const header = await findOrCreateBudget({
        tenantId: scoped.tenant.tenantId,
        budgetId: targetBudgetId || undefined,
        name: targetBudgetId ? fallbackName || first.budgetName : first.budgetName,
        fiscalYear: targetBudgetId ? fallbackYear || first.fiscalYear : first.fiscalYear,
        status: status,
        versionKind: prefs.versionKind,
        scope: prefs.scope,
        companyTag: scoped.tenant.tenantCompanyTag,
      });
      const upserted = await upsertBudgetLines(
        scoped.tenant.tenantId,
        header.id,
        rows.map(function (row) {
          return {
            glNum: row.glNum,
            groupCode: row.groupCode,
            glDesc: row.glDesc,
            period: row.period,
            amount: row.amount,
          };
        })
      );
      imported.push({
        budgetId: header.id,
        name: header.name,
        fiscalYear: header.fiscalYear,
        upserted: upserted,
      });
    }

    let rowCount = 0;
    for (let i = 0; i < imported.length; i++) rowCount += imported[i].upserted;
    const actor = auditActorFromTenant(scoped.tenant);
    await auditGlBudgetsImport({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      entityId: imported.length === 1 ? imported[0].budgetId : targetBudgetId || (imported[0] && imported[0].budgetId) || null,
      summary: "Imported GL budgets (" + rowCount + " rows, " + imported.length + " budget" + (imported.length === 1 ? "" : "s") + ")",
      after: {
        rowCount: rowCount,
        skippedErrors: preview.errorCount,
        budgets: imported,
        fiscalYear: fallbackYear || (imported[0] && imported[0].fiscalYear) || null,
      },
    });

    return NextResponse.json({
      ok: true,
      action: "commit",
      imported: imported,
      skippedErrors: preview.errorCount,
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Import failed";
    const status = msg.indexOf("required") >= 0 || msg.indexOf("not found") >= 0 ? 400 : 500;
    return NextResponse.json({ error: msg }, { status: status });
  }
}
