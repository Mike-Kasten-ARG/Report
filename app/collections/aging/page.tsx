import { redirect } from "next/navigation";
import { COLLECTIONS_HOME_HREF } from "../../lib/products";

/** Aging Dashboard lives at /collections/homepage. Coder 4 owns product nav. */
export default function CollectionsAgingRedirect() {
  redirect(COLLECTIONS_HOME_HREF);
}
