import { redirect } from "next/navigation";

export default function ReturnsDashHome() {
  redirect("/returns-dash/overview");
}
