"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import PresentView from "../../../../components/service/estimates/PresentView";
import { loadEstimateForCustomer } from "../../../../lib/service/dPresent";
import { type CompanySettings, type EstimateDetailDto } from "../../../../lib/service/dView";

export default function PresentEstimatePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [estimate, setEstimate] = useState<EstimateDetailDto | null>(null);
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [error, setError] = useState("");

  useEffect(function () {
    let cancelled = false;
    loadEstimateForCustomer(params.id)
      .then(function (loaded) {
        if (cancelled) return;
        setEstimate(loaded.estimate);
        setSettings(loaded.settings);
      })
      .catch(function (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not lock prices");
      });
    return function () {
      cancelled = true;
    };
  }, [params.id]);

  if (error) {
    return (
      <div className="service-present-overlay fixed inset-0 z-[60] overflow-auto bg-m-dark p-6 text-m-text">
        <p className="text-rose-800 dark:text-rose-300">{error}</p>
      </div>
    );
  }

  if (!estimate || !settings) {
    return (
      <div className="service-present-overlay fixed inset-0 z-[60] overflow-auto bg-m-dark p-6 text-m-text">
        <p className="text-m-text-muted">Preparing estimate… locking prices.</p>
      </div>
    );
  }

  return (
    <PresentView
      estimate={estimate}
      settings={settings}
      onClose={function () {
        router.back();
      }}
      onSign={async function (input) {
        const res = await fetch("/api/service/estimates/" + estimate.id + "/sign", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        });
        const packed = await res.json();
        if (!res.ok) throw new Error(packed.error || "Sign failed");
        setEstimate(packed.estimate);
      }}
      onDecline={async function () {
        const res = await fetch("/api/service/estimates/" + estimate.id + "/decline", { method: "POST" });
        const packed = await res.json();
        if (packed.estimate) setEstimate(packed.estimate);
      }}
    />
  );
}
