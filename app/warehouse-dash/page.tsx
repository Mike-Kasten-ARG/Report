import { redirect } from "next/navigation";

export default function WarehouseDashRedirect() {
  redirect("/operations-dash/overview");
}
