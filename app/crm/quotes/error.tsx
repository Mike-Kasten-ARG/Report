"use client";

import CrmUiError from "../../components/crm/CrmUiError";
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
      <CrmUiError title="Quotes" error={error && error.message ? error.message : "Failed to load CRM quotes"} />
      <button type="button" className="ui-btn-primary mt-4 px-4" onClick={() => reset()}>
        Try again
      </button>
    </CrmOpportunitiesFrame>
  );
}
