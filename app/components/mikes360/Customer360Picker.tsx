"use client";

import { useEffect, useMemo, useState } from "react";
import { overlayCustomerName } from "../../lib/demo/overlay";
import { useDemoMode } from "../../lib/demo/useDemoMode";
import { querySuffix } from "../../lib/auth/tenantFilter";
import {
  CUSTOMER_360_FAVORITES_KEY,
  CUSTOMER_360_RECENT_KEY,
  customer360RowLabel,
  customerPickerKey,
  customerSearchNeedle,
  readCustomerPickerList,
  rememberRecentCustomer,
  toggleFavoriteCustomer,
  type CustomerPickerRow,
} from "../../lib/mikes360/customerSearch";
import VirtualCustomerList from "./VirtualCustomerList";

type Customer360PickerProps = {
  value: string;
  tenantId: string;
  year: string;
  month: string;
  salesman: string;
  branch: string;
  onChange: (cust: string) => void;
};

function displayRow(row: CustomerPickerRow, demo: boolean): CustomerPickerRow {
  return {
    cust: row.cust,
    name: demo ? overlayCustomerName(row.cust) : row.name,
  };
}

function Section({
  title,
  rows,
  value,
  favorites,
  onPick,
  onToggleFavorite,
  emptyLabel,
}: {
  title: string;
  rows: CustomerPickerRow[];
  value: string;
  favorites: Record<string, boolean>;
  onPick: (row: CustomerPickerRow) => void;
  onToggleFavorite: (row: CustomerPickerRow) => void;
  emptyLabel: string;
}) {
  return (
    <div className="mb-4">
      <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">{title}</h3>
      {!rows.length ? (
        <p className="text-xs text-m-text-muted">{emptyLabel}</p>
      ) : (
        <ul className="rounded-xl border border-m-border bg-m-card">
          {rows.map(function (row) {
            const isSel = row.cust === value;
            const fav = !!favorites[row.cust];
            return (
              <li key={row.cust} className="flex min-h-11 items-center gap-1 px-2">
                <button
                  type="button"
                  onClick={function () {
                    onPick(row);
                  }}
                  className={`min-w-0 flex-1 truncate px-1 text-left text-sm ${
                    isSel ? "font-medium text-m-accent" : "text-m-text hover:text-white"
                  }`}
                >
                  {customer360RowLabel(row.cust, row.name)}
                </button>
                <button
                  type="button"
                  aria-label={fav ? "Remove from favorites" : "Add to favorites"}
                  aria-pressed={fav}
                  onClick={function () {
                    onToggleFavorite(row);
                  }}
                  className={`h-9 w-9 shrink-0 rounded-lg text-sm ${fav ? "text-m-accent" : "text-m-text-muted hover:text-white"}`}
                >
                  {fav ? "★" : "☆"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function Customer360Picker({
  value,
  tenantId,
  year,
  month,
  salesman,
  branch,
  onChange,
}: Customer360PickerProps) {
  const { enabled: demoMode } = useDemoMode();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CustomerPickerRow[]>([]);
  const [top, setTop] = useState<CustomerPickerRow[]>([]);
  const [recent, setRecent] = useState<CustomerPickerRow[]>([]);
  const [favorites, setFavorites] = useState<CustomerPickerRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const needle = customerSearchNeedle(q);

  useEffect(
    function () {
      setRecent(readCustomerPickerList(customerPickerKey(CUSTOMER_360_RECENT_KEY, tenantId)));
      setFavorites(readCustomerPickerList(customerPickerKey(CUSTOMER_360_FAVORITES_KEY, tenantId)));
    },
    [tenantId]
  );

  const filterSuffix = useMemo(
    function () {
      const params = new URLSearchParams();
      if (year && year !== "all") params.set("year", year);
      if (month && month !== "all") params.set("month", month);
      if (salesman && salesman !== "all") params.set("salesman", salesman);
      if (branch && branch !== "all") params.set("branch", branch);
      return querySuffix(params, tenantId);
    },
    [year, month, salesman, branch, tenantId]
  );

  useEffect(
    function () {
      const ac = new AbortController();
      const join = filterSuffix ? "&" : "?";
      fetch("/api/mikes-360/customers" + filterSuffix + join + "mode=top", { signal: ac.signal })
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (ac.signal.aborted) return;
          setTop(Array.isArray(d && d.customers) ? d.customers : []);
        })
        .catch(function () {
          if (ac.signal.aborted) return;
          setTop([]);
        });
      return function () {
        ac.abort();
      };
    },
    [filterSuffix]
  );

  useEffect(
    function () {
      if (!needle) {
        setHits([]);
        setSearching(false);
        setSearchError("");
        return;
      }
      const ac = new AbortController();
      const handle = window.setTimeout(function () {
        setSearching(true);
        const join = filterSuffix ? "&" : "?";
        fetch(
          "/api/mikes-360/customers" + filterSuffix + join + "q=" + encodeURIComponent(needle) + "&limit=80",
          { signal: ac.signal }
        )
          .then(function (r) {
            return r.json();
          })
          .then(function (d) {
            if (ac.signal.aborted) return;
            if (d && d.error) {
              setSearchError(String(d.error));
              setHits([]);
              setSearching(false);
              return;
            }
            setSearchError("");
            setHits(Array.isArray(d && d.customers) ? d.customers : []);
            setSearching(false);
          })
          .catch(function (err) {
            if (err && err.name === "AbortError") return;
            setSearchError(err && err.message ? String(err.message) : "Search failed");
            setSearching(false);
          });
      }, 220);
      return function () {
        window.clearTimeout(handle);
        ac.abort();
      };
    },
    [needle, filterSuffix]
  );

  const favoriteMap = useMemo(
    function () {
      const out: Record<string, boolean> = {};
      for (let i = 0; i < favorites.length; i++) out[favorites[i].cust] = true;
      return out;
    },
    [favorites]
  );

  function pick(row: CustomerPickerRow) {
    rememberRecentCustomer(tenantId, row);
    setRecent(readCustomerPickerList(customerPickerKey(CUSTOMER_360_RECENT_KEY, tenantId)));
    onChange(row.cust);
    setQ("");
    setBrowsing(false);
  }

  function star(row: CustomerPickerRow) {
    const next = toggleFavoriteCustomer(tenantId, row);
    setFavorites(next);
  }

  const shownHits = hits.map(function (row) {
    return displayRow(row, demoMode);
  });
  const shownRecent = recent.map(function (row) {
    return displayRow(row, demoMode);
  });
  const shownFavorites = favorites.map(function (row) {
    return displayRow(row, demoMode);
  });
  const shownTop = top.map(function (row) {
    return displayRow(row, demoMode);
  });
  const selected = [shownRecent, shownFavorites, shownTop, shownHits].reduce(function (found, rows) {
    if (found) return found;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].cust === value) return rows[i];
    }
    return found;
  }, null as CustomerPickerRow | null);

  const selectedLabel = selected ? customer360RowLabel(selected.cust, selected.name) : "#" + value;

  if (value && !needle && !browsing) {
    return (
      <div className="w-full max-w-xl" data-testid="customer-360-picker">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-m-border bg-m-card px-3 py-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Customer</p>
            <p className="truncate text-sm text-white">{selectedLabel}</p>
          </div>
          <button type="button" className="ui-btn-secondary shrink-0" onClick={function () { setBrowsing(true); }}>
            Change
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-xl" data-testid="customer-360-picker">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor="customer-360-search" className="block text-[11px] font-medium uppercase tracking-wider text-m-text-muted">
          Find a customer
        </label>
        {value ? (
          <button
            type="button"
            className="text-xs text-drill"
            onClick={function () {
              setBrowsing(false);
              setQ("");
            }}
          >
            Close
          </button>
        ) : null}
      </div>
      <input
        id="customer-360-search"
        data-testid="customer-360-search"
        type="search"
        value={q}
        onChange={function (event) {
          setQ(event.target.value);
        }}
        placeholder="Search customer # or name"
        className="ui-input"
        autoComplete="off"
      />
      {value ? (
        <p className="mt-1 text-xs text-m-text-muted">
          Selected {selectedLabel}
        </p>
      ) : (
        <p className="mt-1 text-xs text-m-text-muted">Search first — or pick a recent, favorite, or top account.</p>
      )}
      {needle ? (
        <div className="mt-3">
          {searching ? <p className="mb-2 text-xs text-m-text-muted">Searching…</p> : null}
          {searchError ? <p className="mb-2 text-xs text-red-400">{searchError}</p> : null}
          <VirtualCustomerList
            rows={shownHits}
            value={value}
            favorites={favoriteMap}
            onPick={pick}
            onToggleFavorite={star}
            emptyLabel={searching ? "Searching…" : "No matching customers"}
          />
        </div>
      ) : (
        <div className="mt-4">
          <Section
            title="Recent"
            rows={shownRecent}
            value={value}
            favorites={favoriteMap}
            onPick={pick}
            onToggleFavorite={star}
            emptyLabel="No recent accounts yet."
          />
          <Section
            title="Favorites"
            rows={shownFavorites}
            value={value}
            favorites={favoriteMap}
            onPick={pick}
            onToggleFavorite={star}
            emptyLabel="Star an account to pin it here."
          />
          <Section
            title="Top accounts"
            rows={shownTop}
            value={value}
            favorites={favoriteMap}
            onPick={pick}
            onToggleFavorite={star}
            emptyLabel="No top accounts in this filter."
          />
        </div>
      )}
    </div>
  );
}
