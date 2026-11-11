"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { DashPageSkeleton } from "../../../components/DashLoadStates";
import StatementChrome from "../../../components/StatementChrome";
import { fmtAcct } from "../../../lib/glFormat";
import { useSelectedTenantId, useTenantContextReady } from "../../../lib/useTenantScope";
import { PUBLIC_UI_ERROR_MESSAGE } from "../../../lib/http/publicErrorMessage";
import { PickOneOrFallback } from "../../../components/PickOneTenantNotice";

type BudgetOpt = { id: string; name: string; fiscalYear: string; status: string };
type Mapping = {
  budgetName: string;
  fiscalYear: string;
  glNum: string;
  groupCode: string;
  field: string;
  fieldKind: "auto" | "account" | "group";
  glDesc: string;
  period: string;
  amount: string;
};
type AccountRow = { glNum: string; glDesc: string; groupCode: string };
type LineMapEntry = {
  sourceKey: string;
  sourceLabel: string;
  glNum: string;
  groupCode: string;
  glDesc: string;
  match: "exact" | "alias" | "manual" | "unmapped";
};
type LineCandidate = {
  sourceKey: string;
  sourceLabel: string;
  rowCount: number;
  suggestedGlNum: string;
  suggestedGroupCode: string;
  suggestedGlDesc: string;
  match: "exact" | "alias" | "manual" | "unmapped";
  mapped: boolean;
  unknown: boolean;
};
type PreviewRow = {
  rowNumber: number;
  budgetName: string;
  fiscalYear: string;
  glNum: string;
  groupCode: string;
  glDesc: string;
  period: number | null;
  amount: number | null;
  sourceKey: string;
  sourceLabel: string;
  errors: string[];
  warnings: string[];
};
type HeaderIssue = { kind: string; message: string };

const EMPTY_MAPPING: Mapping = {
  budgetName: "",
  fiscalYear: "",
  glNum: "",
  groupCode: "",
  field: "",
  fieldKind: "auto",
  glDesc: "",
  period: "",
  amount: "",
};

const MAP_FIELDS: { key: Exclude<keyof Mapping, "fieldKind">; label: string; required?: boolean; note: string }[] = [
  { key: "budgetName", label: "Budget", note: "Header name. Skip if you pick an existing budget below." },
  { key: "fiscalYear", label: "Fiscal year", note: "Matches the ledger fiscal year." },
  { key: "glNum", label: "GL account", note: "General-ledger account number." },
  { key: "groupCode", label: "Group / dimension", note: "Ledger group or dimension." },
  { key: "field", label: "Field (account or group)", note: "Use when the file has one mixed field column" },
  { key: "glDesc", label: "Description", note: "Optional account name — used to suggest a GL map" },
  { key: "period", label: "Period", note: "1-12, P1-P12, month name, or YYYY-MM. Skip for wide month columns." },
  { key: "amount", label: "Amount", note: "Period budget amount. Skip for wide month columns." },
];

function fileToBase64(file: File) {
  return new Promise<string>(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () {
      const result = String(reader.result || "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = function () {
      reject(new Error("Could not read file"));
    };
    reader.readAsDataURL(file);
  });
}

export default function GlBudgetImportPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tenantId = useSelectedTenantId();
  const tenantReady = useTenantContextReady();
  const canWrite = !!tenantId;
  const presetBudget = searchParams.get("budget") || "";
  const [budgets, setBudgets] = useState<BudgetOpt[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [csvText, setCsvText] = useState("");
  const [fileBase64, setFileBase64] = useState("");
  const [fileName, setFileName] = useState("");
  const [source, setSource] = useState("");
  const [layout, setLayout] = useState("long");
  const [mapping, setMapping] = useState<Mapping>(EMPTY_MAPPING);
  const [lineMap, setLineMap] = useState<Record<string, LineMapEntry>>({});
  const [lineCandidates, setLineCandidates] = useState<LineCandidate[]>([]);
  const [targetId, setTargetId] = useState(presetBudget);
  const [newName, setNewName] = useState("");
  const [newYear, setNewYear] = useState(String(new Date().getFullYear()));
  const [newStatus, setNewStatus] = useState("draft");
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [previewMeta, setPreviewMeta] = useState({
    errorCount: 0,
    warningCount: 0,
    validCount: 0,
    totalRows: 0,
    duplicateCount: 0,
    unknownCount: 0,
  });
  const [headerIssues, setHeaderIssues] = useState<HeaderIssue[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);

  const target = useMemo(
    function () {
      for (let i = 0; i < budgets.length; i++) {
        if (budgets[i].id === targetId) return budgets[i];
      }
      return null;
    },
    [budgets, targetId]
  );

  const hasInput = !!(csvText.trim() || fileBase64);

  useEffect(
    function () {
      if (!tenantReady) return;
      if (!canWrite) {
        setLoading(false);
        return;
      }
      fetch("/api/gl/budgets/import")
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (d && d.error) setError(String(d.error));
          setBudgets(Array.isArray(d.budgets) ? d.budgets : []);
          setAccounts(d.catalog && Array.isArray(d.catalog.accountRows) ? d.catalog.accountRows : []);
          if (d.savedMap && d.savedMap.lineMap && typeof d.savedMap.lineMap === "object") {
            setLineMap(d.savedMap.lineMap);
          }
          setLoading(false);
        })
        .catch(function (err) {
          setError(err.message || "Failed to load import catalog");
          setLoading(false);
        });
    },
    [canWrite, tenantReady]
  );

  useEffect(
    function () {
      if (presetBudget) setTargetId(presetBudget);
    },
    [presetBudget]
  );

  function setMap(key: keyof Mapping, value: string) {
    setMapping(function (prev) {
      return Object.assign({}, prev, { [key]: value });
    });
  }

  function applyPreview(data: any) {
    setHeaders(Array.isArray(data.headers) ? data.headers : headers);
    if (data.mapping) setMapping(Object.assign({}, EMPTY_MAPPING, data.mapping));
    else if (data.guessedMapping) setMapping(Object.assign({}, EMPTY_MAPPING, data.guessedMapping));
    setSource(data.source || source);
    setLayout(data.layout || "long");
    setHeaderIssues(Array.isArray(data.headerIssues) ? data.headerIssues : []);
    setLineCandidates(Array.isArray(data.lineCandidates) ? data.lineCandidates : []);
    setPreviewRows((data.preview && data.preview.rows) || []);
    setPreviewMeta({
      errorCount: (data.preview && data.preview.errorCount) || 0,
      warningCount: (data.preview && data.preview.warningCount) || 0,
      validCount: (data.preview && data.preview.validCount) || 0,
      totalRows: (data.preview && data.preview.totalRows) || 0,
      duplicateCount: (data.preview && data.preview.duplicateCount) || 0,
      unknownCount: (data.preview && data.preview.unknownCount) || 0,
    });
  }

  function payload(action: string) {
    return {
      action: action,
      csvText: fileBase64 ? "" : csvText,
      fileBase64: fileBase64,
      fileName: fileName,
      mapping: mapping,
      lineMap: lineMap,
      budgetId: target ? target.id : "",
      budgetName: target ? target.name : newName,
      fiscalYear: target ? target.fiscalYear : newYear,
      status: newStatus,
    };
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    setError(null);
    setNotice(null);
    const lower = file.name.toLowerCase();
    const excel = lower.endsWith(".xlsx") || lower.endsWith(".xls");
    setWorking(true);
    try {
      if (excel) {
        const base64 = await fileToBase64(file);
        setFileBase64(base64);
        setCsvText("");
        const res = await fetch("/api/gl/budgets/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "preview", fileBase64: base64, fileName: file.name, lineMap: lineMap }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to parse Excel");
        applyPreview(data);
      } else {
        const text = await file.text();
        setCsvText(text);
        setFileBase64("");
        const res = await fetch("/api/gl/budgets/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "preview", csvText: text, fileName: file.name, lineMap: lineMap }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to parse CSV");
        applyPreview(data);
      }
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Failed to parse file");
    } finally {
      setWorking(false);
    }
  }

  async function runPreview() {
    if (!hasInput) return;
    setWorking(true);
    setError(null);
    try {
      const res = await fetch("/api/gl/budgets/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload("preview")),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Preview failed");
      applyPreview(data);
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Preview failed");
    } finally {
      setWorking(false);
    }
  }

  async function runCommit() {
    if (!hasInput) return;
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/gl/budgets/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload("commit")),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      const first = Array.isArray(data.imported) && data.imported[0] ? data.imported[0] : null;
      const count = Array.isArray(data.imported)
        ? data.imported.reduce(function (sum: number, row: any) {
            return sum + Number(row.upserted || 0);
          }, 0)
        : 0;
      const skipped = Number(data.skippedErrors || 0);
      setNotice(
        (data.partial ? "Partial import — " : "") +
          "Upserted " +
          count +
          " line(s) into " +
          (data.imported ? data.imported.length : 0) +
          " budget(s)" +
          (skipped ? ". Skipped " + skipped + " invalid row(s)." : ".")
      );
      if (first && first.budgetId) {
        router.push("/gl-dash/budgets/" + first.budgetId);
        return;
      }
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Import failed");
    } finally {
      setWorking(false);
    }
  }

  async function saveMapOnly() {
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/gl/budgets/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save-map", mapping: mapping, lineMap: lineMap }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save mappings");
      setNotice("Saved column and line → GL mappings for this tenant.");
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Failed to save mappings");
    } finally {
      setWorking(false);
    }
  }

  function setLineTarget(sourceKey: string, sourceLabel: string, glNum: string) {
    const account = accounts.filter(function (a) {
      return a.glNum === glNum;
    })[0];
    setLineMap(function (prev) {
      const next = Object.assign({}, prev);
      if (!glNum) {
        delete next[sourceKey];
        return next;
      }
      next[sourceKey] = {
        sourceKey: sourceKey,
        sourceLabel: sourceLabel,
        glNum: glNum,
        groupCode: account ? account.groupCode : "",
        glDesc: account ? account.glDesc : "",
        match: account ? "manual" : "manual",
      };
      return next;
    });
  }

  if (!tenantReady || loading) {
    return <DashPageSkeleton title="Import GL Budget" kpis={0} charts={0} tables={1} />;
  }

  if (!canWrite) {
    return (
      <StatementChrome
        title="Import GL Budget"
        subtitle="Budgets are tenant-scoped. Combined view is read-only."
        filterSlot={
          <p className="text-xs text-commentary mb-4" data-testid="budgets-pick-one-tenant">
            Pick one tenant to edit budgets
          </p>
        }
      >
        <p className="text-xs text-m-text-muted mb-1">
          <Link href="/gl-dash/budgets" className="hover:text-white">
            GL Budgets
          </Link>
          <span> / Import</span>
        </p>
      </StatementChrome>
    );
  }

  return (
    <div>
      <p className="text-xs text-m-text-muted mb-1">
        <Link href="/gl-dash/budgets" className="hover:text-white">
          GL Budgets
        </Link>
        <span> / Import</span>
      </p>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Import GL Budget</h1>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/gl/budgets/template"
            className="inline-flex items-center px-3 py-2 rounded border border-m-border text-sm text-white hover:border-m-accent"
          >
            CSV template
          </a>
          <a
            href="/api/gl/budgets/template?format=xlsx"
            className="inline-flex items-center px-3 py-2 rounded border border-m-border text-sm text-white hover:border-m-accent"
          >
            Excel template
          </a>
          <a
            href="/api/gl/budgets/template?format=xlsx&layout=wide"
            className="inline-flex items-center px-3 py-2 rounded border border-m-border text-sm text-white hover:border-m-accent"
          >
            Wide Excel (Jan–Dec)
          </a>
        </div>
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        Upload Excel/CSV or paste CSV. Map columns, then map each imported line onto a GL account. Valid rows upsert on
        budget + gl_num + group_code + period. Invalid rows are skipped (partial success).
      </p>

      {error ? (
        <div className="mb-6">
          <PickOneOrFallback
            error={error}
            fallback={
              <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
                <p className="text-red-400 font-medium">Error</p>
                <p className="text-red-300 text-sm mt-1">{PUBLIC_UI_ERROR_MESSAGE}</p>
              </div>
            }
          />
        </div>
      ) : null}
      {notice ? (
        <div className="bg-green-900/20 border border-green-500/40 rounded-lg p-4 mb-6">
          <p className="text-green-300 text-sm">{notice}</p>
        </div>
      ) : null}

      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-6">
        <h2 className="text-sm font-semibold text-white mb-3">1. Target budget</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted md:col-span-2">
            Existing budget
            <select
              value={targetId}
              onChange={function (e) {
                setTargetId(e.target.value);
              }}
              className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="">Create from file / new name</option>
              {budgets.map(function (b) {
                return (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.fiscalYear})
                  </option>
                );
              })}
            </select>
          </label>
          {!target ? (
            <>
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
                New name (if not in file)
                <input
                  value={newName}
                  onChange={function (e) {
                    setNewName(e.target.value);
                  }}
                  className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
                Fiscal year
                <input
                  value={newYear}
                  onChange={function (e) {
                    setNewYear(e.target.value);
                  }}
                  className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
                />
              </label>
            </>
          ) : null}
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
            Status for new budgets
            <select
              value={newStatus}
              onChange={function (e) {
                setNewStatus(e.target.value);
              }}
              className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="draft">draft</option>
              <option value="active">active</option>
              <option value="archived">archived</option>
            </select>
          </label>
        </div>
      </div>

      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-6">
        <h2 className="text-sm font-semibold text-white mb-3">2. Excel / CSV</h2>
        <input
          type="file"
          accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={onFile}
          className="text-sm text-m-text file:mr-3 file:px-3 file:py-2 file:rounded file:border-0 file:bg-m-accent file:text-m-on-accent"
        />
        {fileName ? (
          <p className="text-xs text-m-text-muted mt-2">
            {fileName}
            {source ? " · " + source : ""}
            {layout === "wide" ? " · wide month columns" : ""}
          </p>
        ) : null}
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted mt-4">
          Or paste CSV
          <textarea
            value={fileBase64 ? "" : csvText}
            onChange={function (e) {
              setCsvText(e.target.value);
              setFileBase64("");
              if (!fileName || fileName.toLowerCase().indexOf(".xlsx") >= 0) setFileName("paste.csv");
            }}
            rows={6}
            placeholder="budget_name,fiscal_year,gl_num,period,amount"
            className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white font-mono focus:outline-none focus:border-m-accent"
          />
        </label>
        {fileBase64 ? (
          <p className="text-xs text-m-text-muted mt-2">Paste is disabled while an Excel file is loaded. Clear the file input or paste to replace it.</p>
        ) : null}
      </div>

      {headers.length ? (
        <div className="bg-m-card rounded-lg p-5 border border-m-border mb-6">
          <h2 className="text-sm font-semibold text-white mb-3">3. Column map</h2>
          {layout === "wide" ? (
            <p className="text-xs text-emerald-300 mb-3">Detected month/period columns — each will unpivot into fiscal period 1–12.</p>
          ) : null}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {MAP_FIELDS.map(function (field) {
              return (
                <label key={field.key} className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
                  {field.label}
                  {field.required ? " *" : ""}
                  <select
                    value={mapping[field.key]}
                    onChange={function (e) {
                      setMap(field.key, e.target.value);
                    }}
                    className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
                  >
                    <option value="">(not mapped)</option>
                    {headers.map(function (h) {
                      return (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      );
                    })}
                  </select>
                  <span className="normal-case tracking-normal text-[11px] text-m-text-muted">{field.note}</span>
                </label>
              );
            })}
            {mapping.field ? (
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
                Field kind
                <select
                  value={mapping.fieldKind}
                  onChange={function (e) {
                    const kind = e.target.value;
                    setMapping(function (prev) {
                      return Object.assign({}, prev, {
                        fieldKind: kind === "account" || kind === "group" ? kind : "auto",
                      });
                    });
                  }}
                  className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
                >
                  <option value="auto">Auto (match catalog, else account)</option>
                  <option value="account">Always GL account</option>
                  <option value="group">Always group / dimension</option>
                </select>
              </label>
            ) : null}
          </div>
        </div>
      ) : null}

      {lineCandidates.length ? (
        <div className="bg-m-card rounded-lg p-5 border border-m-border mb-6">
          <h2 className="text-sm font-semibold text-white mb-3">4. Map lines → GL accounts</h2>
          <p className="text-xs text-m-text-muted mb-3">
            Each distinct source line from the file maps onto the tenant GL catalog. Mappings persist for later budget
            slices.
          </p>
          <div className="overflow-auto max-h-[40vh] border border-m-border rounded">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-m-border">
                  <th className="px-3 py-2 text-left text-m-text-muted font-medium">Source line</th>
                  <th className="px-3 py-2 text-right text-m-text-muted font-medium">Rows</th>
                  <th className="px-3 py-2 text-left text-m-text-muted font-medium">GL account</th>
                  <th className="px-3 py-2 text-left text-m-text-muted font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {lineCandidates.map(function (line) {
                  const current = lineMap[line.sourceKey];
                  const value = current ? current.glNum : line.suggestedGlNum || "";
                  const status = line.unknown && !current ? "Unknown" : current || line.mapped || value ? "Mapped" : "Needs map";
                  return (
                    <tr key={line.sourceKey} className="border-b border-m-border/50">
                      <td className="px-3 py-2 text-white">{line.sourceLabel}</td>
                      <td className="px-3 py-2 text-right text-m-text">{line.rowCount}</td>
                      <td className="px-3 py-2">
                        <select
                          value={value}
                          onChange={function (e) {
                            setLineTarget(line.sourceKey, line.sourceLabel, e.target.value);
                          }}
                          className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white w-full max-w-md focus:outline-none focus:border-m-accent"
                        >
                          <option value="">Map to GL account…</option>
                          {!accounts.some(function (a) {
                            return a.glNum === line.sourceLabel;
                          }) && line.sourceLabel ? (
                            <option value={line.sourceLabel}>Keep “{line.sourceLabel}” (not in catalog)</option>
                          ) : null}
                          {accounts.map(function (a) {
                            return (
                              <option key={a.glNum} value={a.glNum}>
                                {a.glNum}
                                {a.glDesc ? " — " + a.glDesc : ""}
                              </option>
                            );
                          })}
                        </select>
                      </td>
                      <td className={"px-3 py-2 " + (status === "Unknown" ? "text-red-300" : status === "Needs map" ? "text-amber-200" : "text-emerald-300")}>
                        {status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {hasInput ? (
        <div className="flex flex-wrap gap-3 mb-6">
          <button
            type="button"
            onClick={runPreview}
            disabled={working}
            className="px-3 py-2 rounded border border-m-border text-sm text-white hover:border-m-accent disabled:opacity-50"
          >
            {working ? "Working…" : "Validate & preview"}
          </button>
          <button
            type="button"
            onClick={saveMapOnly}
            disabled={working}
            className="px-3 py-2 rounded border border-m-border text-sm text-white hover:border-m-accent disabled:opacity-50"
          >
            Save mappings
          </button>
          <button
            type="button"
            onClick={runCommit}
            disabled={working || !previewMeta.validCount}
            className="px-3 py-2 bg-m-accent text-m-on-accent rounded text-sm hover:opacity-90 disabled:opacity-50"
          >
            Import {previewMeta.validCount || 0} valid row{previewMeta.validCount === 1 ? "" : "s"}
            {previewMeta.errorCount ? " (skip " + previewMeta.errorCount + ")" : ""}
          </button>
        </div>
      ) : null}

      {previewMeta.totalRows || headerIssues.length ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <div className="bg-m-card border border-m-border rounded-lg p-3">
            <p className="text-[10px] uppercase tracking-wide text-m-text-muted">Valid</p>
            <p className="text-lg text-emerald-300">{previewMeta.validCount}</p>
          </div>
          <div className="bg-m-card border border-m-border rounded-lg p-3">
            <p className="text-[10px] uppercase tracking-wide text-m-text-muted">Unknown accounts</p>
            <p className={"text-lg " + (previewMeta.unknownCount ? "text-red-300" : "text-white")}>{previewMeta.unknownCount}</p>
          </div>
          <div className="bg-m-card border border-m-border rounded-lg p-3">
            <p className="text-[10px] uppercase tracking-wide text-m-text-muted">Duplicates</p>
            <p className={"text-lg " + (previewMeta.duplicateCount ? "text-amber-200" : "text-white")}>{previewMeta.duplicateCount}</p>
          </div>
          <div className="bg-m-card border border-m-border rounded-lg p-3">
            <p className="text-[10px] uppercase tracking-wide text-m-text-muted">Bad headers</p>
            <p className={"text-lg " + (headerIssues.length ? "text-red-300" : "text-white")}>{headerIssues.length}</p>
          </div>
        </div>
      ) : null}

      {headerIssues.length ? (
        <div className="bg-amber-950/30 border border-amber-500/40 rounded-lg p-4 mb-6">
          <p className="text-amber-200 font-medium text-sm">Header issues</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-amber-100 space-y-1">
            {headerIssues.map(function (issue, i) {
              return <li key={issue.message + String(i)}>{issue.message}</li>;
            })}
          </ul>
        </div>
      ) : null}

      {previewMeta.totalRows ? (
        <div className="bg-m-card rounded-lg border border-m-border overflow-auto max-h-[70vh]">
          <div className="px-4 py-3 border-b border-m-border text-sm text-m-text-muted">
            {previewMeta.totalRows} rows · {previewMeta.validCount} valid · {previewMeta.errorCount} errors ·{" "}
            {previewMeta.warningCount} warnings
            {previewMeta.errorCount && previewMeta.validCount ? " · partial import will skip errors" : ""}
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border">
                <th className="px-3 py-2 text-left text-m-text-muted font-medium">Row</th>
                <th className="px-3 py-2 text-left text-m-text-muted font-medium">Budget</th>
                <th className="px-3 py-2 text-left text-m-text-muted font-medium">Year</th>
                <th className="px-3 py-2 text-left text-m-text-muted font-medium">Account</th>
                <th className="px-3 py-2 text-left text-m-text-muted font-medium">Group</th>
                <th className="px-3 py-2 text-left text-m-text-muted font-medium">Period</th>
                <th className="px-3 py-2 text-right text-m-text-muted font-medium">Amount</th>
                <th className="px-3 py-2 text-left text-m-text-muted font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {previewRows.map(function (row) {
                const notes = row.errors.concat(row.warnings).join("; ");
                return (
                  <tr key={row.rowNumber} className="border-b border-m-border/50">
                    <td className="px-3 py-2 text-m-text">{row.rowNumber}</td>
                    <td className="px-3 py-2 text-white">{row.budgetName || "—"}</td>
                    <td className="px-3 py-2 text-m-text">{row.fiscalYear || "—"}</td>
                    <td className="px-3 py-2 text-m-text">{row.glNum || "—"}</td>
                    <td className="px-3 py-2 text-m-text">{row.groupCode || "—"}</td>
                    <td className="px-3 py-2 text-m-text">{row.period || "—"}</td>
                    <td className="px-3 py-2 text-right text-white">{row.amount == null ? "—" : fmtAcct(row.amount)}</td>
                    <td className={"px-3 py-2 " + (row.errors.length ? "text-red-300" : "text-amber-200")}>{notes || "OK"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
