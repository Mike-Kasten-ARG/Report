import type { Metadata } from "next";
import SettingsView from "../../components/service/settings/SettingsView";
import { SERVICE_PRODUCT_NAME } from "../../lib/brand";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Settings · " + SERVICE_PRODUCT_NAME,
  description: "Company, labor rates, tax, and technicians for AskMike Service.",
};

export default function ServiceSettingsPage() {
  return <SettingsView />;
}
