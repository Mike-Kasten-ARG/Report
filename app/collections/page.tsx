import { redirect } from "next/navigation";
import { COLLECTIONS_HOME_HREF } from "../lib/products";

export default function CollectionsIndexPage() {
  redirect(COLLECTIONS_HOME_HREF);
}
