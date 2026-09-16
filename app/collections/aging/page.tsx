import { redirect } from "next/navigation";
import { COLLECTIONS_HOME_HREF } from "../../lib/collections/routes";

/** Aging Dashboard lives at /collections/homepage. */
export default function CollectionsAgingRedirect() {
  redirect(COLLECTIONS_HOME_HREF);
}
