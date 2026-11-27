import type { Metadata } from "next";
import { SERVICE_PRODUCT_NAME } from "../../lib/brand";
import DispatchBoardClient from "../../components/service/dispatch/DispatchBoardClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dispatch · " + SERVICE_PRODUCT_NAME,
};

export default function ServiceDispatchPage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  return <DispatchBoardClient date={searchParams.date} />;
}
