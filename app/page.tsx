import { redirect } from "next/navigation";

export default function Home() {
  redirect("/invoice-dash/overview");
}