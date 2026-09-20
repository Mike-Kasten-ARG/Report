import CrmListPending from "../../components/crm/CrmListPending";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmOpportunitiesFrame from "../opportunities/CrmOpportunitiesFrame";

export default function CrmQuotesLoading() {
  return (
    <CrmOpportunitiesFrame>
      <CrmPageHeader title="Quotes" />
      <div className="mt-6">
        <CrmListPending label="Reading quotes…" />
      </div>
    </CrmOpportunitiesFrame>
  );
}
