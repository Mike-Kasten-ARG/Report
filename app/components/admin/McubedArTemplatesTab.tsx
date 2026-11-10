"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import AskMikeAdminEmptyState from "./AskMikeAdminEmptyState";
import AskMikeAdminErrorState from "./AskMikeAdminErrorState";
import AskMikeAdminLoading from "./AskMikeAdminLoading";
import {
  ArCell,
  ArField,
  ArInlineError,
  ArMoney,
  ArRow,
  ArSendGateBadge,
  ArRetryAction,
  ArTable,
  ArTruncate,
  arBtnClass,
  arBtnPrimaryClass,
  arFormShellClass,
  arInputClass,
  arRowBtnClass,
} from "./McubedArFields";
import { McubedArFormModal } from "./McubedArModal";
import {
  catchArError,
  createArTemplate,
  formatArHttpError,
  loadArTemplates,
  patchArTemplate,
  previewArRun,
  runArDueInvoices,
  type ArRunLive,
  type ArRunPreview,
} from "../../lib/mcubedAr/client";
import { arAutoSendAllowlistLabel } from "../../lib/mcubedAr/emailCopy";
import { defaultEtDateInput, formatEtDate } from "../../lib/mcubedAr/uiDates";
import { formatCentsInput, formatCentsUsd, parsePositiveUsdToCents } from "../../lib/mcubedAr/money";
import type { ArTenantRow, GenerateWouldCreate, TemplateCycle, TemplateRow } from "../../lib/mcubedAr/types";

type TemplateForm = {
  tenantId: string;
  customerName: string;
  cycle: TemplateCycle;
  amount: string;
  recipientEmail: string;
  startDate: string;
  autoSend: boolean;
};

function emptyForm(): TemplateForm {
  return {
    tenantId: "",
    customerName: "",
    cycle: "monthly",
    amount: "",
    recipientEmail: "",
    startDate: defaultEtDateInput(),
    autoSend: false,
  };
}

function formFromTemplate(row: TemplateRow): TemplateForm {
  return {
    tenantId: row.tenantId || "",
    customerName: row.customerName,
    cycle: row.cycle,
    amount: formatCentsInput(row.amountCents),
    recipientEmail: row.recipientEmail,
    startDate: row.startDate,
    autoSend: row.autoSend,
  };
}

export default function McubedArTemplatesTab({ tenants }: { tenants: ArTenantRow[] }) {
  const [rows, setRows] = useState<TemplateRow[]>([]);
  const [sendAllowlist, setSendAllowlist] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorTitle, setErrorTitle] = useState("");
  const [formError, setFormError] = useState("");
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState("");
  const [form, setForm] = useState<TemplateForm>(emptyForm);
  const [editId, setEditId] = useState("");
  const [editForm, setEditForm] = useState<TemplateForm>(emptyForm);
  const [runPreview, setRunPreview] = useState<ArRunPreview | null>(null);
  const [runResult, setRunResult] = useState<ArRunLive | null>(null);
  const [runError, setRunError] = useState("");

  const reload = useCallback(async function () {
    const data = await loadArTemplates();
    setRows(data.rows || []);
    setSendAllowlist(Array.isArray(data.sendAllowlist) ? data.sendAllowlist : []);
    setError("");
    setErrorTitle("");
  }, []);

  async function onRetry() {
    if (pending) return;
    setPending("retry");
    setLoading(true);
    try {
      await reload();
    } catch (err) {
      const formatted = formatArHttpError(err, "Failed to load templates");
      setErrorTitle(formatted.title);
      setError(formatted.message);
    }
    setPending("");
    setLoading(false);
  }

  useEffect(
    function () {
      reload()
        .catch(function (err: unknown) {
          const formatted = formatArHttpError(err, "Failed to load templates");
          setErrorTitle(formatted.title);
          setError(formatted.message);
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [reload]
  );

  function tenantNameById(id: string): string {
    for (let i = 0; i < tenants.length; i++) {
      if (tenants[i].id === id) return tenants[i].name;
    }
    return "";
  }

  function setField<K extends keyof TemplateForm>(key: K, value: TemplateForm[K]) {
    setForm(function (prev) {
      const next = { ...prev };
      next[key] = value;
      return next;
    });
  }

  function onTenantChange(id: string, current: TemplateForm, apply: (next: TemplateForm) => void) {
    const next = { ...current, tenantId: id };
    if (id) {
      const name = tenantNameById(id);
      if (name) next.customerName = name;
    }
    apply(next);
  }

  async function submitForm(current: TemplateForm, id?: string) {
    const parsed = parsePositiveUsdToCents(current.amount);
    if (!parsed.ok) {
      setFormError(parsed.error);
      return false;
    }
    if (!current.customerName.trim()) {
      setFormError("Choose a tenant or enter a customer name");
      return false;
    }
    if (!current.recipientEmail.trim()) {
      setFormError("Recipient email is required");
      return false;
    }
    const payload = {
      tenantId: current.tenantId || undefined,
      customerName: current.customerName.trim(),
      cycle: current.cycle,
      amountCents: parsed.cents,
      recipientEmail: current.recipientEmail.trim(),
      startDate: current.startDate,
      autoSend: current.autoSend,
    };
    if (id) {
      await patchArTemplate(id, payload);
    } else {
      await createArTemplate(payload);
    }
    return true;
  }

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending("add");
    setFormError("");
    try {
      const ok = await submitForm(form);
      if (ok) {
        setForm(emptyForm());
        await reload();
      }
    } catch (err) {
      setFormError(catchArError(err, "Could not create template"));
    }
    setPending("");
  }

  async function onSaveEdit() {
    if (!editId || pending) return;
    setPending("edit");
    setFormError("");
    try {
      const ok = await submitForm(editForm, editId);
      if (ok) {
        setEditId("");
        await reload();
      }
    } catch (err) {
      setFormError(catchArError(err, "Could not update template"));
    }
    setPending("");
  }

  function openEdit(row: TemplateRow) {
    setFormError("");
    setEditForm(formFromTemplate(row));
    setEditId(row.id);
  }

  async function toggleActive(row: TemplateRow) {
    if (pending) return;
    setPending("pause:" + row.id);
    setRowErrors(function (prev) {
      const next = { ...prev };
      delete next[row.id];
      return next;
    });
    try {
      await patchArTemplate(row.id, { active: !row.active });
      await reload();
    } catch (err) {
      const message = catchArError(err, "Could not update template");
      setRowErrors(function (prev) {
        const next = { ...prev };
        next[row.id] = message;
        return next;
      });
    }
    setPending("");
  }

  async function onPreviewRun() {
    if (pending) return;
    setPending("preview");
    setRunError("");
    setRunResult(null);
    try {
      const preview = await previewArRun();
      setRunPreview(preview);
    } catch (err) {
      setRunError(catchArError(err, "Could not preview due invoices"));
    }
    setPending("");
  }

  async function onRunDue() {
    if (pending) return;
    setPending("run");
    setRunError("");
    try {
      const result = await runArDueInvoices();
      setRunResult(result);
      setRunPreview(null);
      await reload();
    } catch (err) {
      setRunError(catchArError(err, "Could not run due invoices"));
    }
    setPending("");
  }

  function runRowLabel(row: GenerateWouldCreate) {
    return (
      row.customerName +
      " · " +
      formatCentsUsd(row.amountCents) +
      " · " +
      formatEtDate(row.periodStart) +
      " – " +
      formatEtDate(row.periodEnd)
    );
  }

  if (loading) return <AskMikeAdminLoading label="Loading templates" />;

  const editTarget = rows.filter(function (row) {
    return row.id === editId;
  })[0];

  return (
    <div>
      {error ? (
        <div className="mb-4">
          <AskMikeAdminErrorState
            title={errorTitle || undefined}
            error={error}
            action={<ArRetryAction onRetry={onRetry} disabled={!!pending} />}
          />
        </div>
      ) : null}
      {formError && !editId ? (
        <div className="mb-4">
          <ArInlineError message={formError} />
        </div>
      ) : null}

      <section className={arFormShellClass}>
        <h2 className="mb-2 text-sm font-semibold text-m-text">Run due invoices</h2>
        <p className="mb-3 text-sm text-m-text-muted">
          Preview lists invoices due today without writing anything. Run due invoices creates them and emails approved
          recipients.
        </p>
        {runError ? (
          <div className="mb-3">
            <ArInlineError message={runError} />
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={arBtnClass} disabled={!!pending} onClick={onPreviewRun}>
            {pending === "preview" ? "Previewing…" : "Preview run"}
          </button>
          <button type="button" className={arBtnPrimaryClass} disabled={!!pending} onClick={onRunDue}>
            {pending === "run" ? "Running…" : "Run due invoices"}
          </button>
        </div>
        {runPreview ? (
          <div className="mt-4 text-sm text-m-text">
            <p>
              Today {formatEtDate(runPreview.today)} · would create {runPreview.wouldCreate.length} · would send{" "}
              {runPreview.wouldSend.length} · held {runPreview.held.length}
            </p>
            {runPreview.wouldCreate.length ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-m-text-muted">
                {runPreview.wouldCreate.map(function (row) {
                  return <li key={row.templateId + row.periodStart}>{runRowLabel(row)}</li>;
                })}
              </ul>
            ) : (
              <p className="mt-2 text-m-text-muted">Nothing due.</p>
            )}
          </div>
        ) : null}
        {runResult ? (
          <p className="mt-4 text-sm text-m-text">
            Today {formatEtDate(runResult.today)} · created {runResult.created} · sent {runResult.sent} · held{" "}
            {runResult.held} · delivery refreshed {runResult.deliveryRefreshed}
          </p>
        ) : null}
      </section>

      <form onSubmit={onAdd} className={arFormShellClass}>
        <h2 className="mb-3 text-sm font-semibold text-m-text">Add template</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <ArField id="ar-tpl-tenant" label="Tenant (optional)">
            <select
              id="ar-tpl-tenant"
              className={arInputClass}
              value={form.tenantId}
              disabled={!!pending}
              onChange={function (e) {
                onTenantChange(e.target.value, form, setForm);
              }}
            >
              <option value="">Free-text customer</option>
              {tenants.map(function (t) {
                return (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                );
              })}
            </select>
          </ArField>
          <ArField id="ar-tpl-customer" label="Customer">
            <input
              id="ar-tpl-customer"
              className={arInputClass}
              value={form.customerName}
              autoComplete="off"
              disabled={!!pending}
              onChange={function (e) {
                setField("customerName", e.target.value);
              }}
            />
          </ArField>
          <ArField id="ar-tpl-cycle" label="Cycle">
            <select
              id="ar-tpl-cycle"
              className={arInputClass}
              value={form.cycle}
              disabled={!!pending}
              onChange={function (e) {
                setField("cycle", e.target.value as TemplateCycle);
              }}
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
            </select>
          </ArField>
          <ArField id="ar-tpl-amount" label="Amount">
            <input
              id="ar-tpl-amount"
              className={arInputClass}
              value={form.amount}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              required
              disabled={!!pending}
              onChange={function (e) {
                setField("amount", e.target.value);
              }}
            />
          </ArField>
          <ArField id="ar-tpl-email" label="Recipient email">
            <input
              id="ar-tpl-email"
              type="email"
              className={arInputClass}
              value={form.recipientEmail}
              autoComplete="off"
              required
              disabled={!!pending}
              onChange={function (e) {
                setField("recipientEmail", e.target.value);
              }}
            />
          </ArField>
          <ArField id="ar-tpl-start" label="Start date">
            <input
              id="ar-tpl-start"
              type="date"
              className={arInputClass}
              value={form.startDate}
              required
              disabled={!!pending}
              onChange={function (e) {
                setField("startDate", e.target.value);
              }}
            />
          </ArField>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-m-text">
          <input
            type="checkbox"
            checked={form.autoSend}
            disabled={!!pending}
            onChange={function (e) {
              setField("autoSend", e.target.checked);
            }}
          />
          {arAutoSendAllowlistLabel(sendAllowlist)}
        </label>
        <button type="submit" className={arBtnPrimaryClass + " mt-4"} disabled={!!pending}>
          {pending === "add" ? "Saving…" : "Add template"}
        </button>
      </form>

      {error ? null : <h2 className="mb-3 text-sm font-semibold text-m-text">Templates</h2>}
      {error ? null : !rows.length ? (
        <AskMikeAdminEmptyState title="No templates" body="Add a cycle, amount, recipient, and start date. Next run is computed, not stored." />
      ) : (
        <ArTable
          fit
          columns={[
            { label: "Customer" },
            { label: "Cycle", className: "w-[4.5rem]" },
            { label: "Amount", className: "w-[5.5rem]" },
            { label: "Recipient" },
            { label: "Next run", className: "w-[7.25rem]" },
            { label: "Last", className: "w-[6.5rem]" },
            { label: "Send", className: "w-[5.75rem]" },
            { label: "", className: "w-[8.5rem]" },
          ]}
        >
          {rows.map(function (row) {
            const busy = !!pending;
            return (
              <ArRow key={row.id}>
                <ArCell compact className="min-w-0">
                  <ArTruncate text={row.customerName} className="font-medium text-m-text" />
                  <span className="mt-0.5 block text-xs text-m-text-muted">{row.active ? "Active" : "Paused"}</span>
                </ArCell>
                <ArCell compact className="capitalize">
                  {row.cycle}
                </ArCell>
                <ArCell compact>
                  <ArMoney cents={row.amountCents} />
                </ArCell>
                <ArCell compact className="min-w-0">
                  <ArTruncate text={row.recipientEmail} />
                </ArCell>
                <ArCell compact>
                  <span className="whitespace-nowrap">{row.nextRunDate ? formatEtDate(row.nextRunDate) : "—"}</span>
                  <span className="mt-0.5 block text-[11px] text-m-text-muted">
                    Starts {formatEtDate(row.startDate)}
                  </span>
                </ArCell>
                <ArCell compact>
                  {row.lastInvoice ? (
                    <span>
                      <span className="whitespace-nowrap">{row.lastInvoice.displayNumber}</span>
                      <span className="mt-0.5 block text-[11px] text-m-text-muted">
                        {formatEtDate(row.lastInvoice.invoiceDate)}
                      </span>
                    </span>
                  ) : (
                    "—"
                  )}
                </ArCell>
                <ArCell compact>
                  <ArSendGateBadge gate={row.sendGate} />
                  {row.autoSend ? (
                    <span className="mt-1 block text-[11px] text-m-text-muted">Auto-send on</span>
                  ) : (
                    <span className="mt-1 block text-[11px] text-m-text-muted">Auto-send off</span>
                  )}
                </ArCell>
                <ArCell compact nowrap>
                  <div className="flex flex-col items-start gap-1">
                    <div className="flex flex-nowrap items-center gap-1">
                      <button
                        type="button"
                        className={arRowBtnClass}
                        disabled={busy}
                        onClick={function () {
                          openEdit(row);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={arRowBtnClass}
                        disabled={busy}
                        onClick={function () {
                          toggleActive(row);
                        }}
                      >
                        {pending === "pause:" + row.id ? "Working…" : row.active ? "Pause" : "Resume"}
                      </button>
                    </div>
                    {rowErrors[row.id] ? <ArInlineError message={rowErrors[row.id]} /> : null}
                  </div>
                </ArCell>
              </ArRow>
            );
          })}
        </ArTable>
      )}

      {editTarget ? (
        <McubedArFormModal
          title={"Edit template · " + editTarget.customerName}
          onClose={function () {
            setEditId("");
            setFormError("");
          }}
          onSubmit={onSaveEdit}
          submitLabel="Save template"
          pending={pending === "edit"}
        >
          {formError ? (
            <div className="mb-3">
              <ArInlineError message={formError} />
            </div>
          ) : null}
          <div className="grid gap-3">
            <ArField id="ar-tpl-edit-tenant" label="Tenant (optional)">
              <select
                id="ar-tpl-edit-tenant"
                className={arInputClass}
                value={editForm.tenantId}
                disabled={pending === "edit"}
                onChange={function (e) {
                  onTenantChange(e.target.value, editForm, setEditForm);
                }}
              >
                <option value="">Free-text customer</option>
                {tenants.map(function (t) {
                  return (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  );
                })}
              </select>
            </ArField>
            <ArField id="ar-tpl-edit-customer" label="Customer">
              <input
                id="ar-tpl-edit-customer"
                className={arInputClass}
                value={editForm.customerName}
                disabled={pending === "edit"}
                onChange={function (e) {
                  setEditForm(function (prev) {
                    return { ...prev, customerName: e.target.value };
                  });
                }}
              />
            </ArField>
            <ArField id="ar-tpl-edit-cycle" label="Cycle">
              <select
                id="ar-tpl-edit-cycle"
                className={arInputClass}
                value={editForm.cycle}
                disabled={pending === "edit"}
                onChange={function (e) {
                  setEditForm(function (prev) {
                    return { ...prev, cycle: e.target.value as TemplateCycle };
                  });
                }}
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
              </select>
            </ArField>
            <ArField id="ar-tpl-edit-amount" label="Amount">
              <input
                id="ar-tpl-edit-amount"
                className={arInputClass}
                value={editForm.amount}
                inputMode="decimal"
                disabled={pending === "edit"}
                onChange={function (e) {
                  setEditForm(function (prev) {
                    return { ...prev, amount: e.target.value };
                  });
                }}
              />
            </ArField>
            <ArField id="ar-tpl-edit-email" label="Recipient email">
              <input
                id="ar-tpl-edit-email"
                type="email"
                className={arInputClass}
                value={editForm.recipientEmail}
                disabled={pending === "edit"}
                onChange={function (e) {
                  setEditForm(function (prev) {
                    return { ...prev, recipientEmail: e.target.value };
                  });
                }}
              />
            </ArField>
            <ArField id="ar-tpl-edit-start" label="Start date">
              <input
                id="ar-tpl-edit-start"
                type="date"
                className={arInputClass}
                value={editForm.startDate}
                disabled={pending === "edit"}
                onChange={function (e) {
                  setEditForm(function (prev) {
                    return { ...prev, startDate: e.target.value };
                  });
                }}
              />
            </ArField>
            <label className="flex items-center gap-2 text-sm text-m-text">
              <input
                type="checkbox"
                checked={editForm.autoSend}
                disabled={pending === "edit"}
                onChange={function (e) {
                  setEditForm(function (prev) {
                    return { ...prev, autoSend: e.target.checked };
                  });
                }}
              />
              {arAutoSendAllowlistLabel(sendAllowlist)}
            </label>
          </div>
        </McubedArFormModal>
      ) : null}
    </div>
  );
}
