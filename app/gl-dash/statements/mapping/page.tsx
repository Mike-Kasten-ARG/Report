"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CardShell } from "../../../components/chrome";
import StatementChrome from "../../../components/StatementChrome";
import { DashPageSkeleton } from "../../../components/DashLoadStates";
import { UiError } from "../../../components/UiStates";
import { COPY } from "../../../lib/copy/format";
import { parseStatementKind, type StatementMapping } from "../../../lib/glStatement";

type MapRow = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  statement: string;
  lineId: string;
  defaultLineId: string;
  issue?: "" | "unmapped" | "misclassified" | "reconciling";
  issueLabel?: string;
};

export default function GlStatementMappingPage() {
  const searchParams = useSearchParams();
  const kind = parseStatementKind(searchParams.get("kind"));
  const [rows, setRows] = useState<MapRow[]>([]);
  const [choices, setChoices] = useState<Array<{ id: string; label: string }>>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState("");
  const [overrides, setOverrides] = useState<Record<string, string>>({});

  useEffect(function () {
    setLoading(true);
    setError("");
    fetch("/api/gl/statements/mapping?kind=" + kind)
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (body && body.error) setError(body.error);
        else {
          setRows(body.rows || []);
          setChoices(body.choices || []);
          setName(body.layoutName || (kind === "bs" ? "Saved Balance Sheet" : "Saved P&L"));
          setOverrides({});
        }
        setLoading(false);
      })
      .catch(function (err) {
        setError(err.message || "Failed to load mapping");
        setLoading(false);
      });
  }, [kind]);

  const grouped = useMemo(function () {
    function blocks(list: MapRow[]) {
      const map: Record<string, MapRow[]> = {};
      for (let i = 0; i < list.length; i++) {
        const g = list[i].groupCode || "Unknown";
        if (!map[g]) map[g] = [];
        map[g].push(list[i]);
      }
      return Object.keys(map)
        .sort()
        .map(function (g) {
          return { group: g, rows: map[g] };
        });
    }
    const attention = rows.filter(function (row) {
      return !!row.issue;
    });
    const rest = rows.filter(function (row) {
      return !row.issue;
    });
    return [
      { heading: attention.length ? "Needs attention" : "", rows: attention, blocks: blocks(attention) },
      { heading: rest.length && attention.length ? "Mapped" : "", rows: rest, blocks: blocks(rest) },
    ].filter(function (section) {
      return section.rows.length > 0;
    });
  }, [rows]);

  function lineFor(row: MapRow) {
    if (overrides[row.glNum]) return overrides[row.glNum];
    return row.lineId;
  }

  async function save() {
    setSaving(true);
    setSavedNote("");
    setError("");
    const mapping: StatementMapping = { groups: {}, accounts: {} };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const lineId = lineFor(row);
      if (row.glNum) mapping.accounts[row.glNum] = lineId;
      const g = String(row.groupCode || "").trim().toUpperCase().replace(/\s+/g, " ");
      if (g && !mapping.groups[g]) mapping.groups[g] = lineId;
    }
    try {
      const res = await fetch("/api/gl/statements/layout", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: kind, name: name, mapping: mapping }),
      });
      const body = await res.json();
      if (!res.ok || (body && body.error)) setError((body && body.error) || "Save failed");
      else setSavedNote("Saved " + (body.name || "layout") + " for this customer.");
    } catch (err: any) {
      setError(err.message || "Save failed");
    }
    setSaving(false);
  }

  if (loading) return <DashPageSkeleton title="GL Account Mapping" kpis={0} charts={0} tables={1} />;

  return (
    <StatementChrome
      title="GL Account Mapping"
      subtitle="Unmapped, misclassified, and Income Summary reconciling accounts are listed first. Map them onto a statement line — or exclude a reconciling item from net income — then save. Users see RECONCILED once net income ties within 0.1%."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/gl-dash/statements/mapping?kind=pl" className={kind === "pl" ? "ui-btn-primary" : "ui-btn"}>
            Profit & Loss
          </Link>
          <Link href="/gl-dash/statements/mapping?kind=bs" className={kind === "bs" ? "ui-btn-primary" : "ui-btn"}>
            Balance Sheet
          </Link>
          <Link href={"/gl-dash/statements/builder?kind=" + kind} className="ui-btn">
            Statement Builder
          </Link>
        </div>
      }
    >
      {error ? <div className="mb-4"><UiError error={error} /></div> : null}
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
          Layout Name
          <input
            value={name}
            onChange={function (e) {
              setName(e.target.value);
            }}
            className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white min-w-[220px]"
          />
        </label>
        <button type="button" className="ui-btn-primary" disabled={saving} onClick={save}>
          {saving ? "Saving…" : COPY.save}
        </button>
        {savedNote ? <p className="text-sm text-emerald-300">{savedNote}</p> : null}
      </div>

      <CardShell padded={false}>
        <div className="overflow-auto max-h-[78vh]">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-m-dark text-[11px] uppercase tracking-wider text-commentary">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Account</th>
                <th className="px-3 py-2 text-left font-medium">Group</th>
                <th className="px-3 py-2 text-left font-medium">Issue</th>
                <th className="px-3 py-2 text-left font-medium">Statement Line</th>
              </tr>
            </thead>
            <tbody>
              {grouped.map(function (section) {
                const heading = section.heading ? (
                  <tr key={"h-" + section.heading} className="border-t border-m-border/60 bg-black/30">
                    <td colSpan={4} className="px-3 py-2 text-[11px] uppercase tracking-wide text-amber-200 font-semibold">
                      {section.heading}
                    </td>
                  </tr>
                ) : null;
                const body = section.blocks.flatMap(function (block) {
                  return block.rows.map(function (row) {
                    return (
                    <tr
                      key={row.glNum + row.groupCode}
                      className="border-t border-m-border/60"
                      data-testid={row.issue ? "gl-mapping-issue-" + row.issue : "gl-mapping-ok"}
                    >
                      <td className="px-3 py-2 text-white">
                        <span className="font-mono text-xs">{row.glNum}</span>
                        <span className="block text-xs text-commentary">{row.glDesc}</span>
                      </td>
                      <td className="px-3 py-2 text-commentary">{row.groupCode}</td>
                      <td className="px-3 py-2">
                        {row.issue ? (
                          <span className="inline-flex items-center rounded-full border border-amber-800/60 bg-amber-950/50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                            {row.issueLabel || row.issue}
                          </span>
                        ) : (
                          <span className="text-xs text-commentary">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <select
                          className="bg-m-dark border border-m-border rounded px-2 py-1 text-sm text-white"
                          value={lineFor(row)}
                          onChange={function (e) {
                            const value = e.target.value;
                            setOverrides(function (prev) {
                              return Object.assign({}, prev, { [row.glNum]: value });
                            });
                          }}
                        >
                          {choices.map(function (choice) {
                            return (
                              <option key={choice.id} value={choice.id}>
                                {choice.label}
                              </option>
                            );
                          })}
                        </select>
                      </td>
                    </tr>
                  );
                  });
                });
                return [heading].concat(body);
              })}
            </tbody>
          </table>
        </div>
      </CardShell>
    </StatementChrome>
  );
}
