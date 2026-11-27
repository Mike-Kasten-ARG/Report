"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import "../../../../components/service/print.css";
import PresentView from "../../../../components/service/estimates/PresentView";
import { type CompanySettings, type EstimateDetailDto } from "../../../../lib/service/_d_contract_shims";
import { fixtureEstimate, FIXTURE_SETTINGS } from "../../../../lib/service/_d_fixtures";

export default function PrintEstimatePage() {
  const params = useParams<{ id: string }>();
  const [estimate, setEstimate] = useState<EstimateDetailDto | null>(null);
  const [settings, setSettings] = useState<CompanySettings>(FIXTURE_SETTINGS);
  const fixture = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("fixture") === "1";

  useEffect(function () {
    if (fixture) {
      setEstimate(fixtureEstimate("presented"));
      return;
    }
    fetch("/api/service/estimates/" + encodeURIComponent(params.id))
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (body.estimate) setEstimate(body.estimate);
        if (body.settings) setSettings(body.settings);
      });
  }, [fixture, params.id]);

  useEffect(function () {
    if (!estimate) return;
    const timer = window.setTimeout(function () {
      window.print();
    }, 400);
    return function () {
      window.clearTimeout(timer);
    };
  }, [estimate]);

  if (!estimate) return <p className="p-6">Loading…</p>;
  return (
    <>
      <style>{`@media print { header, aside, nav, .no-print { display: none !important; } main, .app-main { margin: 0 !important; padding: 0 !important; } body { background: #fff !important; } }`}</style>
      <PresentView estimate={estimate} settings={settings} print />
    </>
  );
}
