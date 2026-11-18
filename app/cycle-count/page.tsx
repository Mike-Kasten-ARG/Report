import ComingSoonPage from "../components/ComingSoonPage";
import { CYCLE_COUNT_BODY, CYCLE_COUNT_HEADING, CYCLE_COUNT_PRODUCT_NAME } from "../lib/comingSoon";

export default function CycleCountComingSoonPage() {
  return (
    <ComingSoonPage productName={CYCLE_COUNT_PRODUCT_NAME} heading={CYCLE_COUNT_HEADING} body={CYCLE_COUNT_BODY} />
  );
}
