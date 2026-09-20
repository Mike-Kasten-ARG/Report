"use client";

import PromiseNotesPanel from "./PromiseNotesPanel";

export { default as PromiseNotesPanel } from "./PromiseNotesPanel";
export { default as CustomerContextDrawer } from "./CustomerContextDrawer";
export { default as OpenNotesButton } from "./OpenNotesButton";

/**
 * Children for CollectionCustomerDrawer (`data-collections-slot="promise-to-pay"`).
 * Invoice checkboxes consume the invoices already on the Letters/Aging customer
 * (Coder 1 eligible population when present). Do not load a second invoice set.
 * Exception create/update stays on /api/collections/exceptions — do not write aging.
 * Mounted from Collection Letters after #120. Same panel as the Notes page.
 * Task List create-task / follow-up calendar is a separate P0 — import
 * OpenNotesButton there later instead of editing those files from this slice.
 */
export default PromiseNotesPanel;
