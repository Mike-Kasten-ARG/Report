"use client";

import { useSearchParams } from "next/navigation";
import RawDataPage from "../../components/RawDataPage";

export default function ArDrilldownPage() {
  const dash = useSearchParams().get("dash");
  const back =
    dash === "ap-paid"
      ? "/ar-ap-dash/ap-payments"
      : dash === "ap-open"
        ? "/ar-ap-dash/ap-open"
        : dash === "ar-paid"
          ? "/ar-ap-dash/paid"
          : "/ar-ap-dash/open";
  return <RawDataPage defaultBack={back} />;
}
