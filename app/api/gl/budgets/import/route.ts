import { NextResponse } from "next/server";
import { auditActorFromTenant, auditGlBudgetsImport } from "../../../../lib/audit";
import { glWriteIdentity, requireGlWrite } from "../../../../lib/glScope";
import {
  collapseValidRows,
  emptyMapping,
  guessMapping,
  mapCsvRows,
  mappingReady,
  mergeColumnMapping,
  normalizeImportTable,
  parseBudgetFile,
  readLineMap,
} from "../../../../lib/glBudget";
import { GL_BUDGET_STATUSES, type GlBudgetImportMapping, type GlBudgetStatus } from "../../../../lib/glBudget/types";
import { parseBudgetPrefs } from "../../../../lib/glBudget/prefs";
import {
  findOrCreateBudget,
  listGlBudgets,
  loadBudgetImportMap,
  loadGlCatalog,
  saveBudgetImportMap,
  upsertBudgetLines,
} from "../../../../lib/glBudget/store";
import { BUDGET_SETUP_USER, GL_BUDGET_CLIENT_400, GL_BUDGET_CLIENT_404 } from "../../../../lib/glBudget/httpError";
import { isGlBudgetSetupError } from "../../../../lib/glBudget/schema";
import { curatedRouteErrorResponse } from "../../../../lib/http/curatedRouteError";
import { internalErrorResponse } from "../../../../lib/http/internalError";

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

export async function GET(request: Request) {
  const scoped = await requireGlWrite(request);
  if (!scoped.ok) return scoped.response;
  const identity = glWriteIdentity(scoped);
  try {
    const [budgets, catalog, savedMap] = await Promise.all([
      listGlBudgets(identity.tenantId),
      loadGlCatalog(scoped.load),
      loadBudgetImportMap(identity.tenantId).catch(function () {
        return null;
      }),
    ]);
    return NextResponse.json({
      budgets: budgets,
      catalog: {
        accounts: catalog.accounts.map(function (a) {
          return a.glNum;
        }),
        accountRows: catalog.accounts,
        groups: catalog.groups.map(function (g) {
          return g.code;
        }),
        groupRows: catalog.groups,
        years: catalog.years,
      },
      savedMap: savedMap
        ? {
            name: savedMap.name,
            columnMapping: savedMap.columnMapping,
            lineMap: savedMap.lineMap,
            updatedAt: savedMap.updatedAt,
          }
        : null,
      mappingHints: {
        budgetName: "Budget header name (or pick an existing budget in the UI)",
        field: "GL account (nte_glb.gl_num / api glNum) or group/dimension (nte_glb.group / api groupCode)",
        period: "Fiscal period 1-12, matching nte_glb per01_end_bal..per12_end_bal and ReportingPeriod.fiscalPeriod",
        amount: "Period amount; compared to /api/gl amount (IS activity, BS ending balance)",
        lineMap: "Imported line labels map onto the tenant GL catalog. Saved per tenant for later budget slices.",
        versionKind: "Optional Coder 1 hook: original | revised | forecast (body.versionKind). Does not invent GL numbers.",
        scope: "Optional Coder 1 hook: { kind: company|branch|dept|account, branch, dept, account } from catalog.",
      },
    });
  } catch (e: any) {
    return internalErrorResponse(e, "gl/budgets/import");
  }
}

export async function POST(request: Request) {
  const scoped = await requireGlWrite(request);
  if (!scoped.ok) return scoped.response;
  const identity = glWriteIdentity(scoped);
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const action = str(body.action || "preview");
    const incoming = readMapping(body.mapping);
    const lineMap = readLineMap(body.lineMap || body.lineMapping);
    const targetBudgetId = str(body.budgetId);
    const fallbackName = str(body.budgetName);
    const fallbackYear = str(body.fiscalYear);

    if (action === "save-map") {
      const saved = await saveBudgetImportMap({
        tenantId: identity.tenantId,
        name: str(body.mapName) || "Budget import map",
        columnMapping: incoming,
        lineMap: lineMap,
      });
      return NextResponse.json({ ok: true, action: "save-map", savedMap: saved });
    }

    const parsed = parseBudgetFile({
      text: String(body.csvText || body.csv || body.text || ""),
      buffer: body.fileBase64 ? Buffer.from(String(body.fileBase64).replace(/^data:[^;]+;base64,/, ""), "base64") : undefined,
      fileName: str(body.fileName),
    });
    const table = parsed.table;
    if (!table.headers.length) {
      return NextResponse.json({ error: "File has no header row", headerIssues: [{ kind: "header", message: "File has no header row" }] }, { status: 400 });
    }
    if (table.rows.length > MAX_ROWS) {
      return NextResponse.json({ error: "File has more than " + MAX_ROWS + " data rows" }, { status: 400 });
    }

    const savedMap = await loadBudgetImportMap(identity.tenantId).catch(function () {
      return null;
    });
    const mapping = mergeColumnMapping(table.headers, incoming, savedMap ? savedMap.columnMapping : null);
    const mergedLineMap = Object.assign({}, savedMap ? savedMap.lineMap : {}, lineMap);
    const normalized = normalizeImportTable(table, mapping, {
      fallbackBudget: !!fallbackName || !!targetBudgetId,
      fallbackYear: !!fallbackYear,
    });

    const catalog = await loadGlCatalog(scoped.load);
    const accountNums = catalog.accounts.map(function (a) {
      return a.glNum;
    });
    const groupCodes = catalog.groups.map(function (g) {
      return g.code;
    });

    const preview = mapCsvRows(normalized.table, normalized.mapping, {
      fallbackBudgetName: fallbackName,
      fallbackFiscalYear: fallbackYear,
      catalog: { accounts: accountNums, groups: groupCodes },
      accountRows: catalog.accounts,
      groupRows: catalog.groups,
      lineMap: mergedLineMap,
      layout: normalized.layout,
      periodColumns: normalized.periodColumns,
      headerIssues: normalized.headerIssues,
    });

    const ready = mappingReady(
      normalized.mapping,
      !!fallbackName || !!targetBudgetId,
      !!fallbackYear,
      normalized.layout === "wide" ? normalized.periodColumns : []
    );

    if (action !== "commit") {
      return NextResponse.json({
        ok: true,
        action: "preview",
        source: parsed.source,
        fileName: parsed.fileName,
        headers: table.headers,
        layout: normalized.layout,
        periodColumns: normalized.periodColumns,
        headerIssues: normalized.headerIssues,
        guessedMapping: guessMapping(table.headers),
        mapping: mapping,
        mappingReady: ready,
        lineCandidates: preview.lineCandidates,
        preview: {
          errorCount: preview.errorCount,
          warningCount: preview.warningCount,
          validCount: preview.validCount,
          duplicateCount: preview.duplicateCount,
          unknownCount: preview.unknownCount,
          totalRows: preview.rows.length,
          rows: preview.rows.slice(0, 100),
          issues: preview.issues.slice(0, 80),
        },
      });
    }

    if (!ready) {
      return NextResponse.json(
        {
          error: "Map budget, field (account or group), and period/amount (or month columns) before importing",
          headerIssues: normalized.headerIssues,
        },
        { status: 400 }
      );
    }
    if (!preview.validCount) {
      return NextResponse.json(
        {
          error: "No valid rows to import",
          preview: {
            errorCount: preview.errorCount,
            unknownCount: preview.unknownCount,
            duplicateCount: preview.duplicateCount,
            rows: preview.rows.filter(function (r) {
              return r.errors.length;
            }).slice(0, 50),
            issues: preview.issues.slice(0, 50),
          },
        },
        { status: 400 }
      );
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
    const prefs = parseBudgetPrefs(body, identity.companyTag);
    if (prefs.scope.kind === "company" && !prefs.scope.company) {
      prefs.scope.company = identity.companyTag;
    }

    const imported: { budgetId: string; name: string; fiscalYear: string; upserted: number }[] = [];
    for (let i = 0; i < order.length; i++) {
      const key = order[i];
      const rows = groups[key];
      const first = rows[0];
      const header = await findOrCreateBudget({
        tenantId: identity.tenantId,
        budgetId: targetBudgetId || undefined,
        name: targetBudgetId ? fallbackName || first.budgetName : first.budgetName,
        fiscalYear: targetBudgetId ? fallbackYear || first.fiscalYear : first.fiscalYear,
        status: status,
        versionKind: prefs.versionKind,
        scope: prefs.scope,
        companyTag: identity.companyTag,
      });
      const upserted = await upsertBudgetLines(
        identity.tenantId,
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

    await saveBudgetImportMap({
      tenantId: identity.tenantId,
      name: str(body.mapName) || "Budget import map",
      columnMapping: mapping,
      lineMap: mergedLineMap,
    }).catch(function () {
      return null;
    });

    let rowCount = 0;
    for (let i = 0; i < imported.length; i++) rowCount += imported[i].upserted;
    const actor = auditActorFromTenant(scoped.tenant);
    const partial = preview.errorCount > 0;
    await auditGlBudgetsImport({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      entityId: imported.length === 1 ? imported[0].budgetId : targetBudgetId || (imported[0] && imported[0].budgetId) || null,
      summary:
        (partial ? "Partially imported" : "Imported") +
        " GL budgets (" +
        rowCount +
        " rows, " +
        imported.length +
        " budget" +
        (imported.length === 1 ? "" : "s") +
        ")",
      after: {
        rowCount: rowCount,
        skippedErrors: preview.errorCount,
        skippedUnknown: preview.unknownCount,
        duplicateCount: preview.duplicateCount,
        partial: partial,
        budgets: imported,
        fiscalYear: fallbackYear || (imported[0] && imported[0].fiscalYear) || null,
      },
    });

    return NextResponse.json({
      ok: true,
      action: "commit",
      imported: imported,
      skippedErrors: preview.errorCount,
      skippedUnknown: preview.unknownCount,
      duplicateCount: preview.duplicateCount,
      validCount: preview.validCount,
      partial: partial,
    });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "gl/budgets/import", {
      client400: GL_BUDGET_CLIENT_400,
      client404: GL_BUDGET_CLIENT_404,
      isSetup: function (err) {
        return isGlBudgetSetupError(err);
      },
      setupCopy: BUDGET_SETUP_USER,
    });
  }
}
