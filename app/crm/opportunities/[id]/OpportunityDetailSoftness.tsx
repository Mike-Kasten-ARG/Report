"use client";

import OpportunitySoftnessChip from "../../../components/crm/OpportunitySoftnessChip";
import { useOpportunitySoftness } from "../../../components/crm/OpportunityVarianceScope";

export default function OpportunityDetailSoftness({ nteCustomerId }: { nteCustomerId: string }) {
  const { softness, loading } = useOpportunitySoftness(nteCustomerId);
  return (
    <div className="mt-3">
      <OpportunitySoftnessChip softness={softness} loading={loading} size="detail" />
    </div>
  );
}
