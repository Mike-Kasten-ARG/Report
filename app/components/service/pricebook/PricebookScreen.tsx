"use client";

import { useCallback, useEffect, useState } from "react";
import { formatMoney } from "../../../lib/format/display";
import { Fragment } from "react";
import {
  SERVICE_PRICEBOOK_MODELS_API,
  SERVICE_PRICEBOOK_PARTS_API,
  SERVICE_PRICEBOOK_SERVICES_API,
} from "../../../lib/service/routes";
import { btnGhost, btnPrimary, inputClass, inputNarrow, ServiceError, ServiceHeading, tdClass, thClass, UiLoading } from "../b/_ui";

type Tab = "models" | "parts" | "services";
type Settings = { laborRate: number; laborCost?: number; taxRate: number; targetMargin?: number };
type Part = { id: string; sku: string; name: string; category: string; unit: string | null; cost?: number; price: number; laborHours: number; installedPrice: number; margin?: number; usedIn: string[]; warrantyMonths: number };
type ServiceRow = { id: string; sku: string; name: string; cost?: number; price: number; laborHours: number };
type BomLine = { partId: string; sku: string; name: string; qty: number; repairPrice: number; partPrice: number; laborHours: number; unit?: "lb" | null };
type Model = { id: string; sku: string; brand: string | null; name: string; cost?: number; price: number; installHours: number; componentCount: number; replaceTotal: number; allPartsRepaired: number; allPartsPctOfReplace: number | null; margin?: number; bom: BomLine[] };

export default function PricebookScreen() {
  const [tab, setTab] = useState<Tab>("models");
  const [settings, setSettings] = useState<Settings>({ laborRate: 145, taxRate: 0.07 });
  const [parts, setParts] = useState<Part[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [openModel, setOpenModel] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [status, setStatus] = useState<number>();
  const [newPart, setNewPart] = useState(false);
  const [newService, setNewService] = useState(false);
  const [newModel, setNewModel] = useState(false);
  const [partForm, setPartForm] = useState({ name: "", sku: "", category: "Other", unit: "", cost: "0", price: "0", laborHours: "0" });
  const [serviceForm, setServiceForm] = useState({ name: "", sku: "", cost: "0", price: "0", laborHours: "0" });
  const [modelForm, setModelForm] = useState({ name: "", sku: "", brand: "", category: "", cost: "0", price: "0", installHours: "0" });

  const load = useCallback(
    function () {
      setLoading(true);
      setError(null);
      Promise.all([
        fetch(SERVICE_PRICEBOOK_PARTS_API, { cache: "no-store" }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, status: r.status, body: b }; }); }),
        fetch(SERVICE_PRICEBOOK_SERVICES_API, { cache: "no-store" }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, status: r.status, body: b }; }); }),
        fetch(SERVICE_PRICEBOOK_MODELS_API, { cache: "no-store" }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, status: r.status, body: b }; }); }),
      ]).then(function (res) {
        const failed = res.find(function (r) { return !r.ok || r.body.error; });
        if (failed) {
          setError(failed.body.error || "Couldn't load");
          setStatus(failed.status);
        } else {
          setParts(res[0].body.parts || []);
          if (res[0].body.settings) setSettings(res[0].body.settings);
          setServices(res[1].body.services || []);
          setModels(res[2].body.models || []);
        }
        setLoading(false);
      }).catch(function () {
        setError("Couldn't load");
        setLoading(false);
      });
    },
    []
  );

  useEffect(function () { load(); }, [load]);

  async function patchJson(url: string, method: string, body?: unknown) {
    const res = await fetch(url, {
      method: method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(function () { return { error: "Couldn't save" }; });
    if (!res.ok || json.error) {
      setSaveError(json.error || "Couldn't save");
      return null;
    }
    setSaveError(null);
    return json;
  }

  async function savePartField(id: string, field: string, value: string) {
    const ok = await patchJson(SERVICE_PRICEBOOK_PARTS_API + "/" + id, "PATCH", { [field]: Number(value) });
    if (ok) load();
  }

  async function saveModelField(id: string, field: string, value: string) {
    const ok = await patchJson(SERVICE_PRICEBOOK_MODELS_API + "/" + id, "PATCH", { [field]: Number(value) });
    if (ok) load();
  }

  async function saveServiceField(id: string, field: string, value: string) {
    const ok = await patchJson(SERVICE_PRICEBOOK_SERVICES_API + "/" + id, "PATCH", { [field]: Number(value) });
    if (ok) load();
  }

  function FormSaveError() {
    if (!saveError) return null;
    return (
      <p className="sm:col-span-3 text-sm text-alert-critical" role="alert">
        {saveError}
      </p>
    );
  }

  if (loading && !parts.length && !models.length && !services.length) return <UiLoading label="Loading pricebook" />;

  const showCost = Object.prototype.hasOwnProperty.call(settings, "laborCost");
  const modelCols = showCost ? 7 : 6;

  return (
    <div>
      {error ? <div className="mb-4"><ServiceError title="Pricebook" error={error} status={status} onRetry={load} /></div> : null}
      <ServiceHeading
        eyebrow="AskMike Service"
        title="Pricebook"
        sub="Equipment is built from components, so a full replacement and a component repair price from the same catalog."
      />
      <div className={"mb-6 grid gap-3 rounded-lg border border-m-border bg-m-card p-4 " + (showCost ? "sm:grid-cols-4" : "sm:grid-cols-2")}>
        <div><p className="text-xs text-m-text-muted">Labor rate (billed)</p><p className="text-white">{formatMoney(settings.laborRate)}/h</p></div>
        {showCost ? (
          <div><p className="text-xs text-m-text-muted">Labor cost (burdened)</p><p className="text-white">{formatMoney(settings.laborCost)}/h</p></div>
        ) : null}
        <div><p className="text-xs text-m-text-muted">Sales tax on materials</p><p className="text-white">{Math.round(settings.taxRate * 10000) / 100}%</p></div>
        {showCost ? (
          <div><p className="text-xs text-m-text-muted">Target margin</p><p className="text-white">{Math.round((settings.targetMargin || 0) * 10000) / 100}%</p></div>
        ) : null}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" className={tab === "models" ? btnPrimary : btnGhost} onClick={function () { setTab("models"); }}>Equipment ({models.length})</button>
        <button type="button" className={tab === "parts" ? btnPrimary : btnGhost} onClick={function () { setTab("parts"); }}>Components ({parts.length})</button>
        <button type="button" className={tab === "services" ? btnPrimary : btnGhost} onClick={function () { setTab("services"); }}>Services ({services.length})</button>
      </div>
      {saveError && !newPart && !newService && !newModel ? (
        <p className="mb-3 text-sm text-alert-critical" role="alert">{saveError}</p>
      ) : null}
      {tab === "models" ? (
        <div>
          <button type="button" className={btnPrimary + " mb-3"} onClick={function () { setNewModel(true); }}>New equipment model</button>
          {newModel ? (
            <div className="mb-4 grid gap-2 rounded-lg border border-m-border bg-m-card p-4 sm:grid-cols-3">
              <input className={inputClass} placeholder="Name" value={modelForm.name} onChange={function (e) { setModelForm({ ...modelForm, name: e.target.value }); }} />
              <input className={inputClass} placeholder="SKU" value={modelForm.sku} onChange={function (e) { setModelForm({ ...modelForm, sku: e.target.value }); }} />
              <input className={inputClass} placeholder="Brand" value={modelForm.brand} onChange={function (e) { setModelForm({ ...modelForm, brand: e.target.value }); }} />
              {showCost ? (
                <input className={inputClass} placeholder="Cost" value={modelForm.cost} onChange={function (e) { setModelForm({ ...modelForm, cost: e.target.value }); }} />
              ) : null}
              <input className={inputClass} placeholder="Price" value={modelForm.price} onChange={function (e) { setModelForm({ ...modelForm, price: e.target.value }); }} />
              <input className={inputClass} placeholder="Install hours" value={modelForm.installHours} onChange={function (e) { setModelForm({ ...modelForm, installHours: e.target.value }); }} />
              <FormSaveError />
              <div className="flex gap-2 sm:col-span-3">
                <button type="button" className={btnPrimary} onClick={async function () { const ok = await patchJson(SERVICE_PRICEBOOK_MODELS_API, "POST", modelForm); if (ok) { setNewModel(false); load(); } }}>Create</button>
                <button type="button" className={btnGhost} onClick={function () { setNewModel(false); }}>Cancel</button>
              </div>
            </div>
          ) : null}
          <div className="overflow-x-auto rounded-lg border border-m-border">
            <table className="min-w-full text-sm">
              <thead className="bg-m-card"><tr>
                <th className={thClass}>Model</th>
                {showCost ? <th className={thClass}>Cost</th> : null}
                <th className={thClass}>Price</th><th className={thClass}>Install h</th><th className={thClass}>Replace</th><th className={thClass}>All parts</th><th className={thClass}></th>
              </tr></thead>
              <tbody>
                {models.map(function (row) {
                  return (
                    <Fragment key={row.id}>
                      <tr className="border-t border-m-border">
                        <td className={tdClass}>
                          <button type="button" className="text-left text-white" onClick={function () { setOpenModel(openModel === row.id ? null : row.id); }}>
                            <span className="font-medium">{(row.brand ? row.brand + " " : "") + row.name}</span>
                            <span className="block text-xs text-m-text-muted">{row.sku} · {row.componentCount} components</span>
                          </button>
                        </td>
                        {showCost ? (
                          <td className={tdClass}><input className={inputClass + " w-24"} defaultValue={row.cost} onBlur={function (e) { saveModelField(row.id, "cost", e.target.value); }} /></td>
                        ) : null}
                        <td className={tdClass}><input className={inputClass + " w-24"} defaultValue={row.price} onBlur={function (e) { saveModelField(row.id, "price", e.target.value); }} /></td>
                        <td className={tdClass}><input className={inputClass + " w-20"} defaultValue={row.installHours} onBlur={function (e) { saveModelField(row.id, "installHours", e.target.value); }} /></td>
                        <td className={tdClass}>{formatMoney(row.replaceTotal)}</td>
                        <td className={tdClass}>{formatMoney(row.allPartsRepaired)}{row.allPartsPctOfReplace != null ? <span className="ml-1 text-xs text-m-text-muted">{row.allPartsPctOfReplace}% of replacing</span> : null}</td>
                        <td className={tdClass}><button type="button" className={btnGhost} onClick={async function () { if (!window.confirm("Delete this equipment model?")) return; await patchJson(SERVICE_PRICEBOOK_MODELS_API + "/" + row.id, "DELETE"); load(); }}>Delete</button></td>
                      </tr>
                      {openModel === row.id ? (
                        <tr key={row.id + "-bom"} className="border-t border-m-border bg-m-dark/40">
                          <td className={tdClass} colSpan={modelCols}>
                            <p className="mb-2 text-xs uppercase text-m-text-muted">Bill of materials</p>
                            {saveError ? <p className="mb-2 text-sm text-alert-critical" role="alert">{saveError}</p> : null}
                            <table className="min-w-full text-sm">
                              <thead>
                                <tr>
                                  <th className={thClass}>Component</th>
                                  <th className={thClass}>SKU</th>
                                  <th className={thClass}>Qty</th>
                                  <th className={thClass}>Part</th>
                                  <th className={thClass}>Labor h</th>
                                  <th className={thClass}>Labor $</th>
                                  <th className={thClass}>Repair</th>
                                  <th className={thClass}></th>
                                </tr>
                              </thead>
                              <tbody>
                                {row.bom.map(function (line) {
                                  const laborDollars = Math.max(0, line.repairPrice - line.partPrice * line.qty);
                                  return (
                                    <tr key={line.partId} className="border-t border-m-border/60">
                                      <td className={tdClass}>{line.name}</td>
                                      <td className={tdClass + " text-m-text-muted"}>{line.sku}</td>
                                      <td className={tdClass}>
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            className={btnGhost + " px-2 py-1"}
                                            aria-label="Decrease qty"
                                            disabled={line.qty <= 1}
                                            onClick={async function () {
                                              const next = Math.round((line.qty - 1) * 100) / 100;
                                              if (next <= 0) return;
                                              const ok = await patchJson(SERVICE_PRICEBOOK_MODELS_API + "/" + row.id + "/bom", "PATCH", { partId: line.partId, qty: next });
                                              if (ok) load();
                                            }}
                                          >
                                            −
                                          </button>
                                          <input
                                            className={inputNarrow + " w-16 text-center"}
                                            defaultValue={line.qty}
                                            aria-label="Qty"
                                            onBlur={async function (e) {
                                              const ok = await patchJson(SERVICE_PRICEBOOK_MODELS_API + "/" + row.id + "/bom", "PATCH", { partId: line.partId, qty: Number(e.target.value) });
                                              if (ok) load();
                                            }}
                                          />
                                          <button
                                            type="button"
                                            className={btnGhost + " px-2 py-1"}
                                            aria-label="Increase qty"
                                            onClick={async function () {
                                              const ok = await patchJson(SERVICE_PRICEBOOK_MODELS_API + "/" + row.id + "/bom", "PATCH", { partId: line.partId, qty: line.qty + 1 });
                                              if (ok) load();
                                            }}
                                          >
                                            +
                                          </button>
                                        </div>
                                      </td>
                                      <td className={tdClass}>{formatMoney(line.partPrice)}</td>
                                      <td className={tdClass}>{line.laborHours}</td>
                                      <td className={tdClass}>{formatMoney(laborDollars)}</td>
                                      <td className={tdClass}>{formatMoney(line.repairPrice)}</td>
                                      <td className={tdClass}>
                                        <select className={inputNarrow + " w-40"} defaultValue="" onChange={async function (e) { if (!e.target.value) return; const ok = await patchJson(SERVICE_PRICEBOOK_MODELS_API + "/" + row.id + "/bom", "PATCH", { fromPartId: line.partId, toPartId: e.target.value }); if (ok) load(); }}>
                                          <option value="">Swap</option>
                                          {parts.map(function (p) { return <option key={p.id} value={p.id}>{p.name}</option>; })}
                                        </select>
                                        <button type="button" className={btnGhost + " ml-2"} onClick={async function () { const ok = await patchJson(SERVICE_PRICEBOOK_MODELS_API + "/" + row.id + "/bom?partId=" + encodeURIComponent(line.partId), "DELETE"); if (ok) load(); }}>Remove</button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                            <select className={inputClass + " mt-2 max-w-md"} defaultValue="" onChange={async function (e) { if (!e.target.value) return; const ok = await patchJson(SERVICE_PRICEBOOK_MODELS_API + "/" + row.id + "/bom", "POST", { partId: e.target.value, qty: 1 }); if (ok) load(); e.target.value = ""; }}>
                              <option value="">+ Add a component from the catalog</option>
                              {parts.map(function (p) { return <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>; })}
                            </select>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {tab === "parts" ? (
        <div>
          <button type="button" className={btnPrimary + " mb-3"} onClick={function () { setNewPart(true); }}>New component</button>
          {newPart ? (
            <div className="mb-4 grid gap-2 rounded-lg border border-m-border bg-m-card p-4 sm:grid-cols-3">
              <input className={inputClass} placeholder="Name" value={partForm.name} onChange={function (e) { setPartForm({ ...partForm, name: e.target.value }); }} />
              <input className={inputClass} placeholder="SKU" value={partForm.sku} onChange={function (e) { setPartForm({ ...partForm, sku: e.target.value }); }} />
              <select className={inputClass} value={partForm.category} onChange={function (e) { setPartForm({ ...partForm, category: e.target.value }); }}>
                {["Cooling","Heating","Electrical","Plumbing","Refrigerant","Other"].map(function (c) { return <option key={c}>{c}</option>; })}
              </select>
              <select className={inputClass} value={partForm.unit} onChange={function (e) { setPartForm({ ...partForm, unit: e.target.value }); }}>
                <option value="">Each</option>
                <option value="lb">Pound</option>
              </select>
              {showCost ? (
                <input className={inputClass} placeholder="Cost" value={partForm.cost} onChange={function (e) { setPartForm({ ...partForm, cost: e.target.value }); }} />
              ) : null}
              <input className={inputClass} placeholder="Price" value={partForm.price} onChange={function (e) { setPartForm({ ...partForm, price: e.target.value }); }} />
              <input className={inputClass} placeholder="Labor h" value={partForm.laborHours} onChange={function (e) { setPartForm({ ...partForm, laborHours: e.target.value }); }} />
              <FormSaveError />
              <div className="flex gap-2 sm:col-span-3">
                <button type="button" className={btnPrimary} onClick={async function () { const ok = await patchJson(SERVICE_PRICEBOOK_PARTS_API, "POST", partForm); if (ok) { setNewPart(false); load(); } }}>Create</button>
                <button type="button" className={btnGhost} onClick={function () { setNewPart(false); }}>Cancel</button>
              </div>
            </div>
          ) : null}
          <div className="overflow-x-auto rounded-lg border border-m-border">
            <table className="min-w-full text-sm">
              <thead className="bg-m-card"><tr>
                <th className={thClass}>Name</th><th className={thClass}>SKU</th>
                {showCost ? <th className={thClass}>Cost</th> : null}
                <th className={thClass}>Price</th><th className={thClass}>Labor h</th><th className={thClass}>Installed</th><th className={thClass}></th>
              </tr></thead>
              <tbody>
                {parts.map(function (row) {
                  return (
                    <tr key={row.id} className="border-t border-m-border">
                      <td className={tdClass}>{row.name}{row.unit === "lb" ? <span className="ml-1 text-xs text-m-text-muted">per lb</span> : null}</td>
                      <td className={tdClass}>{row.sku}<div className="text-xs text-m-text-muted">{row.category}{row.usedIn.length ? " · " + row.usedIn.join(", ") : ""}</div></td>
                      {showCost ? (
                        <td className={tdClass}><input className={inputClass + " w-24"} defaultValue={row.cost} onBlur={function (e) { savePartField(row.id, "cost", e.target.value); }} /></td>
                      ) : null}
                      <td className={tdClass}><input className={inputClass + " w-24"} defaultValue={row.price} onBlur={function (e) { savePartField(row.id, "price", e.target.value); }} /></td>
                      <td className={tdClass}><input className={inputClass + " w-20"} defaultValue={row.laborHours} onBlur={function (e) { savePartField(row.id, "laborHours", e.target.value); }} /></td>
                      <td className={tdClass}>{formatMoney(row.installedPrice)}</td>
                      <td className={tdClass}><button type="button" className={btnGhost} onClick={async function () { if (!window.confirm("Delete this component?")) return; await patchJson(SERVICE_PRICEBOOK_PARTS_API + "/" + row.id, "DELETE"); load(); }}>Delete</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {tab === "services" ? (
        <div>
          <button type="button" className={btnPrimary + " mb-3"} onClick={function () { setNewService(true); }}>New service</button>
          {newService ? (
            <div className="mb-4 grid gap-2 rounded-lg border border-m-border bg-m-card p-4 sm:grid-cols-3">
              <input className={inputClass} placeholder="Name" value={serviceForm.name} onChange={function (e) { setServiceForm({ ...serviceForm, name: e.target.value }); }} />
              <input className={inputClass} placeholder="SKU" value={serviceForm.sku} onChange={function (e) { setServiceForm({ ...serviceForm, sku: e.target.value }); }} />
              {showCost ? (
                <input className={inputClass} placeholder="Cost" value={serviceForm.cost} onChange={function (e) { setServiceForm({ ...serviceForm, cost: e.target.value }); }} />
              ) : null}
              <input className={inputClass} placeholder="Price" value={serviceForm.price} onChange={function (e) { setServiceForm({ ...serviceForm, price: e.target.value }); }} />
              <input className={inputClass} placeholder="Labor h" value={serviceForm.laborHours} onChange={function (e) { setServiceForm({ ...serviceForm, laborHours: e.target.value }); }} />
              <FormSaveError />
              <div className="flex gap-2 sm:col-span-3">
                <button type="button" className={btnPrimary} onClick={async function () { const ok = await patchJson(SERVICE_PRICEBOOK_SERVICES_API, "POST", serviceForm); if (ok) { setNewService(false); load(); } }}>Create</button>
                <button type="button" className={btnGhost} onClick={function () { setNewService(false); }}>Cancel</button>
              </div>
            </div>
          ) : null}
          <div className="overflow-x-auto rounded-lg border border-m-border">
            <table className="min-w-full text-sm">
              <thead className="bg-m-card"><tr>
                <th className={thClass}>Name</th><th className={thClass}>SKU</th>
                {showCost ? <th className={thClass}>Cost</th> : null}
                <th className={thClass}>Price</th><th className={thClass}>Labor h</th><th className={thClass}></th>
              </tr></thead>
              <tbody>
                {services.map(function (row) {
                  return (
                    <tr key={row.id} className="border-t border-m-border">
                      <td className={tdClass}>{row.name}</td>
                      <td className={tdClass}>{row.sku}</td>
                      {showCost ? (
                        <td className={tdClass}><input className={inputClass + " w-24"} defaultValue={row.cost} onBlur={function (e) { saveServiceField(row.id, "cost", e.target.value); }} /></td>
                      ) : null}
                      <td className={tdClass}><input className={inputClass + " w-24"} defaultValue={row.price} onBlur={function (e) { saveServiceField(row.id, "price", e.target.value); }} /></td>
                      <td className={tdClass}><input className={inputClass + " w-20"} defaultValue={row.laborHours} onBlur={function (e) { saveServiceField(row.id, "laborHours", e.target.value); }} /></td>
                      <td className={tdClass}><button type="button" className={btnGhost} onClick={async function () { if (!window.confirm("Delete this service?")) return; await patchJson(SERVICE_PRICEBOOK_SERVICES_API + "/" + row.id, "DELETE"); load(); }}>Delete</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
