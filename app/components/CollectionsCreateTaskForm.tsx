"use client";

import { useEffect, useMemo, useState } from "react";
import { localIsoDate } from "../lib/collections/followUp";
import type { CollectionTask } from "../lib/collections/tasks";
import { PUBLIC_UI_ERROR_MESSAGE, apiUiErrorText } from "../lib/http/publicErrorMessage";

export type CreateTaskCustomer = {
  id: string;
  name: string;
};

type CreateTaskResponse = {
  ok?: boolean;
  task?: CollectionTask;
  error?: string;
};

async function readJson(res: Response) {
  return res.json().catch(function () {
    return null;
  });
}

export default function CollectionsCreateTaskForm({
  customerId,
  customerName,
  customers,
  compact,
  onCreated,
}: {
  customerId?: string;
  customerName?: string;
  customers?: CreateTaskCustomer[];
  compact?: boolean;
  onCreated?: (task: CollectionTask) => void;
}) {
  const lockedId = String(customerId || "").trim();
  const [id, setId] = useState(lockedId);
  const [name, setName] = useState(String(customerName || "").trim());
  const [followUpAt, setFollowUpAt] = useState(localIsoDate());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<CreateTaskCustomer[]>([]);

  useEffect(
    function () {
      setId(lockedId);
      setName(String(customerName || "").trim());
    },
    [lockedId, customerName]
  );

  useEffect(
    function () {
      if (lockedId || (Array.isArray(customers) && customers.length)) return;
      let cancelled = false;
      fetch("/api/collections/context/customers?q=", { cache: "no-store" })
        .then(async function (res) {
          const payload = await readJson(res);
          if (cancelled || !res.ok || !payload) return;
          const rows = Array.isArray(payload.customers) ? payload.customers : [];
          const next: CreateTaskCustomer[] = [];
          for (let i = 0; i < rows.length && next.length < 80; i++) {
            const row = rows[i] || {};
            const cid = String(row.id || row.customerId || row.cust_num || "").trim();
            if (!cid) continue;
            next.push({ id: cid, name: String(row.name || row.customerName || cid).trim() || cid });
          }
          setSuggestions(next);
        })
        .catch(function () {
          // Manual customer # still works when aging/context is empty.
        });
      return function () {
        cancelled = true;
      };
    },
    [lockedId, customers]
  );

  const options = useMemo(
    function () {
      return Array.isArray(customers) && customers.length ? customers : suggestions;
    },
    [customers, suggestions]
  );

  async function submit() {
    const customer = String(lockedId || id).trim();
    setBusy(true);
    setError(null);
    setFlash(null);
    const res = await fetch("/api/collections/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customer,
        customerName: name || customer,
        followUpAt: followUpAt,
      }),
    });
    const payload = (await readJson(res)) as CreateTaskResponse | null;
    setBusy(false);
    if (!res.ok || !payload || payload.error) {
      setError(apiUiErrorText((payload && payload.error) || PUBLIC_UI_ERROR_MESSAGE, res.status));
      return;
    }
    setFlash("Follow-up scheduled for " + (payload.task && payload.task.followUpAt ? payload.task.followUpAt : followUpAt) + ".");
    if (!lockedId) {
      setId("");
      setName("");
    }
    if (payload.task && onCreated) onCreated(payload.task);
  }

  return (
    <section className={compact ? "space-y-3" : "ui-card space-y-3 p-4"}>
      {compact ? null : (
        <div>
          <h2 className="text-sm font-semibold text-white">Create a task</h2>
          <p className="mt-1 text-xs leading-relaxed text-m-text-muted">
            Set a follow-up date to place this customer on the Task List calendar. Promise-to-pay uses that same date.
            Aging is optional.
          </p>
        </div>
      )}
      {error ? (
        <div className="ui-error" role="alert">
          <p className="text-sm text-red-200">{error}</p>
        </div>
      ) : null}
      {flash ? <p className="text-sm text-green-300">{flash}</p> : null}
      <div className={compact ? "space-y-3" : "grid grid-cols-1 gap-3 sm:grid-cols-3"}>
        {lockedId ? (
          <p className="text-sm text-white">
            <span className="block text-[11px] uppercase tracking-wide text-m-text-muted">Customer</span>
            {name || lockedId}
            <span className="mt-0.5 block text-xs text-m-text-muted">{lockedId}</span>
          </p>
        ) : (
          <>
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Customer #</span>
              <input
                className="ui-input"
                list="collections-create-task-customers"
                value={id}
                onChange={function (event) {
                  const next = event.target.value;
                  setId(next);
                  for (let i = 0; i < options.length; i++) {
                    if (options[i].id === next && !name) {
                      setName(options[i].name);
                      break;
                    }
                  }
                }}
                placeholder="Cust # (required)"
              />
              {options.length ? (
                <datalist id="collections-create-task-customers">
                  {options.map(function (row) {
                    return (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    );
                  })}
                </datalist>
              ) : null}
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Customer name</span>
              <input
                className="ui-input"
                value={name}
                onChange={function (event) {
                  setName(event.target.value);
                }}
                placeholder="Optional"
              />
            </label>
          </>
        )}
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Follow-up date</span>
          <input
            className="ui-input"
            type="date"
            value={followUpAt}
            onChange={function (event) {
              setFollowUpAt(event.target.value);
            }}
          />
        </label>
      </div>
      <button type="button" className="ui-btn-primary" disabled={busy || !(lockedId || id).trim() || !followUpAt} onClick={submit}>
        {busy ? "Saving…" : "Create task"}
      </button>
    </section>
  );
}
