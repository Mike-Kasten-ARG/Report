import { redirect } from "next/navigation";

export default function InventoryLackingRedirect({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const params = new URLSearchParams();
  const keys = Object.keys(searchParams || {});
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = searchParams[key];
    if (Array.isArray(value)) {
      for (let j = 0; j < value.length; j++) params.append(key, value[j]);
    } else if (value != null && value !== "") {
      params.set(key, value);
    }
  }
  const qs = params.toString();
  redirect(qs ? "/inventory-dash/shorts?" + qs : "/inventory-dash/shorts");
}
