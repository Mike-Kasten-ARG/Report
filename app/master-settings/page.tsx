import { redirect } from "next/navigation";

export default function MasterSettingsIndexPage() {
  redirect("/master-settings/tenants");
}
