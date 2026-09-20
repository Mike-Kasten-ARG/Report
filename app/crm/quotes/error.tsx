"use client";

import { UiError } from "../../components/UiStates";
import CrmOpportunitiesFrame from "../opportunities/CrmOpportunitiesFrame";

export default function CrmQuotesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <CrmOpportunitiesFrame>
      <UiError title="Quotes" error={error && error.message ? String(error.message) : "Failed to load CRM quotes"} />
      <button type="button" className="ui-btn-primary mt-4 px-4" onClick={() => reset()}>
        Try again
      </button>
    </CrmOpportunitiesFrame>
  );
}
