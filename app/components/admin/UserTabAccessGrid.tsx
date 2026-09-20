"use client";

import { GRANTABLE_TAB_IDS, GRANTABLE_TABS } from "../../lib/nav/tabs";

function hasId(ids: string[], id: string) {
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] === id) return true;
  }
  return false;
}

function toggleId(ids: string[], id: string) {
  if (hasId(ids, id)) {
    const out: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] !== id) out.push(ids[i]);
    }
    return out;
  }
  return ids.concat([id]);
}

export default function UserTabAccessGrid(props: {
  idPrefix: string;
  selected: string[];
  disabled?: boolean;
  onChange: (next: string[]) => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <p className="text-xs uppercase tracking-wide text-m-text-muted">BI tab access</p>
        <button
          type="button"
          disabled={props.disabled}
          onClick={function () {
            props.onChange(GRANTABLE_TAB_IDS.slice());
          }}
          className="px-2 py-0.5 rounded border border-m-border text-[11px] text-white hover:border-m-accent disabled:opacity-50"
        >
          Select all
        </button>
        <button
          type="button"
          disabled={props.disabled}
          onClick={function () {
            props.onChange([]);
          }}
          className="px-2 py-0.5 rounded border border-m-border text-[11px] text-white hover:border-m-accent disabled:opacity-50"
        >
          Clear
        </button>
      </div>
      <div className="grid gap-1 sm:grid-cols-2">
        {GRANTABLE_TABS.map(function (tab) {
          const inputId = props.idPrefix + "-" + tab.id;
          const on = hasId(props.selected, tab.id);
          return (
            <label key={tab.id} htmlFor={inputId} className="flex items-center gap-2 text-sm text-white py-0.5">
              <input
                id={inputId}
                type="checkbox"
                checked={on}
                disabled={props.disabled}
                onChange={function () {
                  props.onChange(toggleId(props.selected, tab.id));
                }}
              />
              <span>{tab.name}</span>
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-m-text-muted">
        Same grantable tabs as the live sidebar. Master logins always see every tab, including User Master.
        The user must sign in again (or switch tenant) after a save.
      </p>
    </div>
  );
}
