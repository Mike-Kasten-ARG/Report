import type { Metadata } from "next";
import { SERVICE_PRODUCT_NAME } from "../../lib/brand";
import MyDayClient from "../../components/service/jobs/MyDayClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Day · " + SERVICE_PRODUCT_NAME,
};

export default function ServiceMyDayPage({
  searchParams,
}: {
  searchParams: { date?: string; tech?: string };
}) {
  return <MyDayClient date={searchParams.date} tech={searchParams.tech} />;
}
