import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Product entry for BI. Live gate is in layout; Home stays at `/`. */
export default async function BiHome() {
  redirect("/");
}
