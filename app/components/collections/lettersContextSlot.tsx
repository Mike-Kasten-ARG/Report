"use client";

import PromiseNotesPanel from "./PromiseNotesPanel";

export { default as PromiseNotesPanel } from "./PromiseNotesPanel";
export { default as CustomerContextDrawer } from "./CustomerContextDrawer";

/**
 * Children for Coder 2 CollectionCustomerDrawer
 * (`data-collections-slot="promise-to-pay"`). Do not edit Letters page files here.
 *
 * After #120 is on main:
 *
 *   <CollectionCustomerDrawer customer={drawerCustomer} onClose={onClose}>
 *     {drawerCustomer ? (
 *       <PromiseNotesPanel
 *         customerId={drawerCustomer.id}
 *         customerName={drawerCustomer.name}
 *         invoices={drawerCustomer.invoices}
 *       />
 *     ) : null}
 *   </CollectionCustomerDrawer>
 *
 * Promise due dates use followUpAt (ISO date).
 */
export default PromiseNotesPanel;
