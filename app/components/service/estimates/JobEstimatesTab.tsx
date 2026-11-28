"use client";

import { useCallback, useEffect, useState } from "react";
import PickOneTenantNotice from "../../PickOneTenantNotice";
import JobTabSkeleton from "../JobTabSkeleton";
import { DEFAULT_PRICING_SETTINGS } from "../../../lib/service/pricing";
import {
  type CompanySettings,
  type EstimateDetailDto,
  type PricingCatalog,
} from "../../../lib/service/dView";
import { isPickOneTenantError } from "../../../lib/tenantScopeConstants";
import EstimateEditor from "./EstimateEditor";
import PricebookAddModal from "./PricebookAddModal";

const EMPTY_CATALOG: PricingCatalog = { parts: {}, services: {}, models: {}, bom: {} };
const EMPTY_SETTINGS: CompanySettings = {
  ...DEFAULT_PRICING_SETTINGS,
  companyName: "",
  companyPhone: null,
  companyEmail: null,
  companyAddress: null,
  logoUrl: null,
  estimateTerms: null,
  invoiceTerms: null,
  timezone: "America/New_York",
  apr: DEFAULT_PRICING_SETTINGS.financeApr || 0.0999,
  termMonths: DEFAULT_PRICING_SETTINGS.financeTermMonths || 60,
};

export default function JobEstimatesTab({
  jobId,
  estimateId,
  onChanged,
}: {
  jobId: string;
  estimateId?: string;
  onChanged?: () => void;
}) {
  const [estimate, setEstimate] = useState<EstimateDetailDto | null>(null);
  const [catalog, setCatalog] = useState<PricingCatalog>(EMPTY_CATALOG);
  const [settings, setSettings] = useState<CompanySettings>(EMPTY_SETTINGS);
  const [pickOne, setPickOne] = useState(false);
  const [error, setError] = useState("");
  const [picker, setPicker] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async function () {
    try {
      setError("");
      const res = await fetch("/api/service/estimates?jobId=" + encodeURIComponent(jobId));
      const body = await res.json().catch(function () {
        return {};
      });
      if (res.status === 400 && isPickOneTenantError(body)) {
        setPickOne(true);
        return;
      }
      if (!res.ok) {
        setError(body.error || "Could not load estimates");
        return;
      }
      const rows = body.estimates || [];
      if (!rows.length) {
        setEstimate(null);
        return;
      }
      const id = estimateId || rows[0].id;
      const detail = await fetch("/api/service/estimates/" + encodeURIComponent(id));
      const packed = await detail.json().catch(function () {
        return {};
      });
      if (!detail.ok) {
        setError(packed.error || "Could not load estimates");
        return;
      }
      if (packed.estimate) setEstimate(packed.estimate);
      if (packed.catalog) setCatalog(packed.catalog);
      if (packed.settings) setSettings(packed.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load estimates");
    } finally {
      setLoaded(true);
    }
  }, [estimateId, jobId]);

  useEffect(function () {
    load();
  }, [load]);

  async function mutate(path: string, method: string, body?: unknown, notifyParent = true) {
    const res = await fetch(path, {
      method: method,
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const packed = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) throw new Error(packed.error || "Request failed");
    if (packed.estimate) setEstimate(packed.estimate);
    if (notifyParent && onChanged) onChanged();
  }

  if (pickOne) return <PickOneTenantNotice title="Estimates" />;
  if (error) {
    return (
      <div>
        <p className="text-sm text-rose-800 dark:text-rose-300">{error}</p>
        <button
          type="button"
          className="mt-2 text-sm text-m-text underline"
          onClick={function () {
            setLoaded(false);
            load();
          }}
        >
          Retry
        </button>
      </div>
    );
  }
  if (!loaded) {
    return <JobTabSkeleton label="Loading estimates" />;
  }
  if (!estimate) {
    return (
      <div className="rounded-xl border border-dashed border-m-border p-8 text-center">
        <p className="text-m-text-muted">No estimates on this job yet.</p>
        <button
          type="button"
          className="mt-3 rounded-lg bg-m-accent px-3 py-1.5 text-sm text-m-on-accent"
          onClick={async function () {
            await mutate("/api/service/estimates", "POST", { jobId: jobId, name: "Estimate" });
          }}
        >
          New estimate
        </button>
      </div>
    );
  }

  return (
    <>
      <EstimateEditor
        estimate={estimate}
        catalog={catalog}
        settings={settings}
        onSelectPresent={function () {
          window.location.href = "/service/estimates/" + estimate.id + "/present";
        }}
        onRevise={function () {
          mutate("/api/service/estimates/" + estimate.id + "/revise", "POST", undefined, false);
        }}
        onDuplicate={function (optionId) {
          mutate("/api/service/estimates/" + estimate.id + "/options", "POST", { duplicateFrom: optionId });
        }}
        onAddOption={function () {
          mutate("/api/service/estimates/" + estimate.id + "/options", "POST", {});
        }}
        onRename={function (name) {
          mutate("/api/service/estimates/" + estimate.id, "PATCH", { name: name });
        }}
        onDiscount={function (optionId, pct) {
          mutate("/api/service/estimates/" + estimate.id + "/options/" + optionId, "PATCH", { discountPct: pct });
        }}
        onMode={function (lineId, mode) {
          mutate("/api/service/estimates/" + estimate.id + "/lines/" + lineId, "PATCH", { mode: mode });
        }}
        onParts={function (lineId, parts) {
          mutate("/api/service/estimates/" + estimate.id + "/lines/" + lineId + "/parts", "PUT", { parts: parts });
        }}
        onRemoveLine={function (lineId) {
          mutate("/api/service/estimates/" + estimate.id + "/lines/" + lineId, "DELETE");
        }}
        onAddFromPricebook={function () {
          setPicker(true);
        }}
      />
      {picker ? (
        <PricebookAddModal
          catalog={catalog}
          onClose={function () {
            setPicker(false);
          }}
          onAdd={function (item) {
            const option = estimate.options[0];
            if (!option) return;
            mutate("/api/service/estimates/" + estimate.id + "/options/" + option.id + "/lines", "POST", {
              kind: item.kind,
              partId: item.kind === "part" ? item.id : null,
              serviceId: item.kind === "service" ? item.id : null,
              qty: 1,
            });
            setPicker(false);
          }}
        />
      ) : null}
    </>
  );
}
