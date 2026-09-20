"use client";

import {
  PRODUCT_ACCESS_IDS,
  PRODUCT_ACCESS_LABELS,
  type ProductAccessId,
  type TenantProductFlags,
} from "../../lib/auth/productAccess";

export default function TenantProductChecks(props: {
  idPrefix: string;
  value: TenantProductFlags;
  locked?: boolean;
  disabled?: boolean;
  onChange?: (next: TenantProductFlags) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {PRODUCT_ACCESS_IDS.map(function (id: ProductAccessId) {
        const inputId = props.idPrefix + "-" + id;
        return (
          <label
            key={id}
            htmlFor={inputId}
            className={`flex items-center gap-2 text-sm py-0.5 ${
              props.locked ? "text-m-text-muted" : "text-white"
            }`}
          >
            <input
              id={inputId}
              type="checkbox"
              checked={!!props.value[id]}
              disabled={props.locked || props.disabled}
              onChange={function () {
                if (props.locked || !props.onChange) return;
                const next = {
                  bi: props.value.bi,
                  crm: props.value.crm,
                  collections: props.value.collections,
                };
                next[id] = !props.value[id];
                props.onChange(next);
              }}
            />
            <span>
              {PRODUCT_ACCESS_LABELS[id]}
              {id === "bi" ? <span className="text-xs text-m-text-muted"> · Ask Mike BI</span> : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}
