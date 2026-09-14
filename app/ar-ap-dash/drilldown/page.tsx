"use client";

import { useSearchParams } from "next/navigation";
import RawDataPage from "../../components/RawDataPage";

export default function ArDrilldownPage() {
  const dash = useSearchParams().get("dash");
  return <RawDataPage defaultBack={dash === "ar-paid" ? "/ar-ap-dash/paid" : "/ar-ap-dash/open"} />;
}
