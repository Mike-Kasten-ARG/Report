"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import PresentView from "../../../../components/service/estimates/PresentView";
import { type CompanySettings, type EstimateDetailDto } from "../../../../lib/service/_d_contract_shims";
import { fixtureEstimate, FIXTURE_SETTINGS } from "../../../../lib/service/_d_fixtures";

export default function PresentEstimatePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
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

  if (!estimate) return <p className="p-6 text-m-text-muted">Loading estimate…</p>;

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
