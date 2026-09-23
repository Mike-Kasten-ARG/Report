import { redirect } from "next/navigation";
import { auth } from "../../../auth";
import { canAccessProduct, type ProductAccessId } from "./productAccess";
import { firstAllowedProductHref } from "../products";

/** Page-level product gate. Master always passes. Everyone else follows tenant flags. */
export async function requireProductPage(productId: ProductAccessId) {
  const session = await auth();
  const user = session && session.user;
  if (!user || !(user.userId || user.username)) {
    redirect("/login");
  }
  const access = {
    isMaster: !!(user && user.isMaster),
    forceDemo: !!(user && user.forceDemo),
    username: user && user.username,
    allowedProducts: user && Array.isArray(user.allowedProducts) ? user.allowedProducts : null,
  };
  if (canAccessProduct(access, productId)) return;
  const next = firstAllowedProductHref(access);
  redirect(next || "/no-access");
}
