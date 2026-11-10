import ComingSoonPage from "../components/ComingSoonPage";
import { TRUCK_ROUTING_BODY, TRUCK_ROUTING_PRODUCT_NAME } from "../lib/comingSoon";

export default function TruckRoutingComingSoonPage() {
  return <ComingSoonPage productName={TRUCK_ROUTING_PRODUCT_NAME} body={TRUCK_ROUTING_BODY} />;
}
