"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import PresentView from "../../../../components/service/estimates/PresentView";
import { loadEstimateForCustomer } from "../../../../lib/service/dPresent";
import { type CompanySettings, type EstimateDetailDto } from "../../../../lib/service/dView";

export default function PrintEstimatePage() {
  const params = useParams<{ id: string }>();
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

  useEffect(function () {
    if (!estimate) return;
    const timer = window.setTimeout(function () {
      window.print();
    }, 400);
    return function () {
      window.clearTimeout(timer);
    };
  }, [estimate]);

  if (error) return <p className="p-6 text-rose-800 dark:text-rose-300">{error}</p>;
  if (!estimate || !settings) return <p className="p-6">Preparing estimate… locking prices.</p>;
  return <PresentView estimate={estimate} settings={settings} print />;
}
