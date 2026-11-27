"use client";

/**
 * SEAM (owner: B / Coder 2). C's job Overview imports this exact name and props.
 * Keep the export name and the props shape.
 */

import { useCallback, useEffect, useState } from "react";
import { formatMoney } from "../../../lib/format/display";
import {
  SERVICE_EQUIPMENT_API,
  SERVICE_PRICEBOOK_MODELS_API,
  serviceJobHref,
} from "../../../lib/service/routes";
import { btnGhost, btnPrimary, inputClass, ServiceError, tdClass, thClass, UiEmpty, UiLoading } from "../b/_ui";

export type EquipmentTableProps = {
  locationId: string;
  /** Job context: shows Quote repair / Quote replace buttons (D's quick-add API). */
  jobId?: string | null;
  onQuote?: (installedEquipmentId: string, mode: "full" | "repair") => void;
};

export type EquipmentRow = {
  id: string;
  locationId: string;
  modelId: string | null;
  brand: string | null;
  modelName: string | null;
  modelSku: string | null;
  replacePrice: number | null;
  description: string | null;
  installYear: number | null;
  ageYears: number | null;
  serial: string | null;
  whereInstalled: string | null;
  jobs?: { id: string; number: number; jobType: string; summary: string; status: string }[];
  locationJobs?: { id: string; number: number; jobType: string; summary: string; status: string }[];
  estimates?: { id: string; number: number; name: string; status: string; jobId: string }[];
};

type ModelOption = { id: string; sku: string; brand: string | null; name: string };

export default function EquipmentTable({ locationId, jobId, onQuote }: EquipmentTableProps) {
  const [rows, setRows] = useState<EquipmentRow[]>([]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number>();
  const [editing, setEditing] = useState<Partial<EquipmentRow> & { id?: string } | null>(null);
  const [openHistory, setOpenHistory] = useState<string | null>(null);

  const load = useCallback(
    function () {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (locationId) params.set("locationId", locationId);
      Promise.all([
        fetch(SERVICE_EQUIPMENT_API + (params.toString() ? "?" + params.toString() : ""), { cache: "no-store" }),
        fetch(SERVICE_PRICEBOOK_MODELS_API, { cache: "no-store" }),
      ])
        .then(async function (res) {
          const [eqRes, modelRes] = res;
          const eqBody = await eqRes.json().catch(function () {
            return { error: "Couldn't load" };
          });
          const modelBody = await modelRes.json().catch(function () {
            return {};
          });
          if (!eqRes.ok || eqBody.error) {
            setStatus(eqRes.status);
            setError(eqBody.error || "Couldn't load");
            setRows([]);
          } else {
            setRows(Array.isArray(eqBody.equipment) ? eqBody.equipment : []);
          }
          setModels(Array.isArray(modelBody.models) ? modelBody.models : []);
          setLoading(false);
        })
        .catch(function () {
          setError("Couldn't load");
          setLoading(false);
        });
    },
    [locationId]
  );

  useEffect(
    function () {
      load();
    },
    [load]
  );

  async function save() {
    if (!editing) return;
    const loc = editing.locationId || locationId;
    const payload = {
      locationId: loc,
      modelId: editing.modelId || null,
      description: editing.description || "",
      installYear: editing.installYear || null,
      serial: editing.serial || "",
      whereInstalled: editing.whereInstalled || "",
    };
    const url = editing.id ? SERVICE_EQUIPMENT_API + "/" + editing.id : SERVICE_EQUIPMENT_API;
    const res = await fetch(url, {
      method: editing.id ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(function () {
      return { error: "Couldn't save" };
    });
    if (!res.ok || body.error) {
      setError(body.error || "Couldn't save");
      setStatus(res.status);
      return;
    }
    setEditing(null);
    load();
  }

  if (loading) return <UiLoading label="Loading equipment" />;
  if (error) return <ServiceError error={error} status={status} onRetry={load} />;

  const showQuote = !!(jobId && onQuote);

  return (
    <div data-testid="service-equipment-table">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-m-text-muted">Installed equipment</p>
        {locationId ? (
          <button
            type="button"
            className={btnPrimary}
            onClick={function () {
              setEditing({ locationId: locationId, installYear: new Date().getFullYear() });
            }}
          >
            Add equipment
          </button>
        ) : null}
      </div>
      {editing ? (
        <div className="mb-4 grid gap-2 rounded-lg border border-m-border bg-m-card p-3 sm:grid-cols-2">
          <label className="text-xs text-m-text-muted">
            Model
            <select
              className={inputClass + " mt-1"}
              value={editing.modelId || ""}
              onChange={function (e) {
                setEditing({ ...editing, modelId: e.target.value || null });
              }}
            >
              <option value="">Unknown / imported</option>
              {models.map(function (m) {
                return (
                  <option key={m.id} value={m.id}>
                    {(m.brand ? m.brand + " " : "") + m.name}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="text-xs text-m-text-muted">
            Year
            <input
              className={inputClass + " mt-1"}
              type="number"
              value={editing.installYear || ""}
              onChange={function (e) {
                setEditing({ ...editing, installYear: e.target.value ? Number(e.target.value) : null });
              }}
            />
          </label>
          <label className="text-xs text-m-text-muted">
            Serial
            <input
              className={inputClass + " mt-1"}
              value={editing.serial || ""}
              onChange={function (e) {
                setEditing({ ...editing, serial: e.target.value });
              }}
            />
          </label>
          <label className="text-xs text-m-text-muted">
            Where installed
            <input
              className={inputClass + " mt-1"}
              value={editing.whereInstalled || ""}
              onChange={function (e) {
                setEditing({ ...editing, whereInstalled: e.target.value });
              }}
            />
          </label>
          <div className="sm:col-span-2 flex gap-2">
            <button type="button" className={btnPrimary} onClick={save}>
              Save
            </button>
            <button
              type="button"
              className={btnGhost}
              onClick={function () {
                setEditing(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <UiEmpty>No equipment at this location yet.</UiEmpty>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-m-border">
          <table className="min-w-full text-sm">
            <thead className="bg-m-card">
              <tr>
                <th className={thClass}>Equipment</th>
                <th className={thClass + " hidden sm:table-cell"}>Installed</th>
                <th className={thClass}>Serial</th>
                <th className={thClass + " hidden sm:table-cell"}>Replace</th>
                <th className={thClass}></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(function (row) {
                const title = [row.brand, row.modelName].filter(Boolean).join(" ") || row.description || "Equipment";
                const old = (row.ageYears || 0) >= 12;
                return (
                  <tr key={row.id} className="border-t border-m-border">
                    <td className={tdClass}>
                      <div className="font-medium text-white">{title}</div>
                      <div className="text-xs text-m-text-muted">
                        {(row.whereInstalled || "—") + (row.modelSku ? " · " + row.modelSku : "")}
                      </div>
                    </td>
                    <td className={tdClass + " hidden sm:table-cell"}>
                      {row.installYear || "—"}
                      {row.ageYears != null ? (
                        <span className={old ? " ml-2 text-alert-critical" : " ml-2 text-m-text-muted"}>
                          {row.ageYears} yrs old
                        </span>
                      ) : null}
                    </td>
                    <td className={tdClass + " max-w-[7rem] truncate sm:max-w-none"} title={row.serial || undefined}>
                      {row.serial || "—"}
                    </td>
                    <td className={tdClass + " hidden sm:table-cell"}>{row.replacePrice != null ? formatMoney(row.replacePrice) : "—"}</td>
                    <td className={tdClass}>
                      {showQuote ? (
                        <>
                          <button
                            type="button"
                            className={btnGhost}
                            onClick={function () {
                              if (onQuote) onQuote(row.id, "repair");
                            }}
                          >
                            Quote repair
                          </button>
                          <button
                            type="button"
                            className={btnGhost + " ml-2"}
                            onClick={function () {
                              if (onQuote) onQuote(row.id, "full");
                            }}
                          >
                            Quote replace
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        className={btnGhost}
                        onClick={function () {
                          setEditing(row);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={btnGhost + " ml-2"}
                        onClick={function () {
                          setOpenHistory(openHistory === row.id ? null : row.id);
                        }}
                      >
                        History
                      </button>
                      {openHistory === row.id ? (
                        <div className="mt-2 text-xs text-m-text-muted">
                          {(!row.jobs || !row.jobs.length) && (!row.estimates || !row.estimates.length) && (!row.locationJobs || !row.locationJobs.length) ? (
                            <p>No job or estimate history for this unit yet.</p>
                          ) : (
                            <div className="space-y-2">
                              {(row.jobs || []).length || (row.estimates || []).length ? (
                                <ul className="space-y-1">
                                  {(row.jobs || []).map(function (job) {
                                    return (
                                      <li key={job.id}>
                                        <a className="text-m-text underline underline-offset-2" href={serviceJobHref(job.id)}>
                                          Job #{job.number}
                                        </a>{" "}
                                        {job.jobType} · {job.status}
                                      </li>
                                    );
                                  })}
                                  {(row.estimates || []).map(function (est) {
                                    return (
                                      <li key={est.id}>
                                        EST-{est.number} {est.name} · {est.status}
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : null}
                              {(row.locationJobs || []).length ? (
                                <div>
                                  <p className="mb-1 font-medium text-white/80">Jobs at this location</p>
                                  <ul className="space-y-1">
                                    {(row.locationJobs || []).map(function (job) {
                                      return (
                                        <li key={job.id}>
                                          <a className="text-m-text underline underline-offset-2" href={serviceJobHref(job.id)}>
                                            Job #{job.number}
                                          </a>{" "}
                                          {job.jobType} · {job.status}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </div>
                              ) : null}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
