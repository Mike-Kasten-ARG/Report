"use client";

import PromiseNotesPanel from "./PromiseNotesPanel";

export { default as PromiseNotesPanel } from "./PromiseNotesPanel";
export { default as CustomerContextDrawer } from "./CustomerContextDrawer";

/**
 * Children for CollectionCustomerDrawer (`data-collections-slot="promise-to-pay"`).
 * Mounted from Collection Letters after #120. Same panel as Task List + Notes page.
 *
 * Promise due dates use followUpAt (ISO date) so Task List calendar can read them.
 */
export default PromiseNotesPanel;
