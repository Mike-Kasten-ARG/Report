"use client";

import { useState } from "react";
import CustomerContextDrawer from "./CustomerContextDrawer";

type InvoiceOption = {
  invoiceNum: string;
  balance?: number;
};

/**
 * Coder 2 Letters extension slot.
 * Mount on a customer row (do not rewrite CollectionLettersClient):
 *
 *   import LettersCustomerContext from "../../components/collections/lettersContextSlot";
 *   <LettersCustomerContext customerId={customer.id} customerName={customer.name} invoices={customer.invoices} />
 *
 * Promise due dates use shared field followUpAt (ISO date) for Coder 4 Task List.
 */
export default function LettersCustomerContext({
  customerId,
  customerName,
  invoices,
}: {
  customerId: string;
  customerName: string;
  invoices?: InvoiceOption[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="ui-btn-primary shrink-0 px-3 text-xs"
        onClick={function () {
          setOpen(true);
        }}
      >
        Notes
      </button>
      <CustomerContextDrawer
        open={open}
        onClose={function () {
          setOpen(false);
        }}
        customerId={customerId}
        customerName={customerName}
        invoices={invoices}
      />
    </>
  );
}

export { CustomerContextDrawer };
