"use client";

import EntityChooser from "./EntityChooser";
import { overlayCustomerName } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";

type CustomerOption = {
  cust: string;
  name: string;
};

export default function CustomerChooser({
  customers,
  value,
  onChange,
}: {
  customers: CustomerOption[];
  value: string;
  onChange: (cust: string) => void;
}) {
  const { enabled: demoMode } = useDemoMode();
  const options = (customers || []).map(function (row) {
    const name = demoMode ? overlayCustomerName(row.cust || row.name) : row.name;
    return { id: row.cust, name: name, sub: row.cust };
  });
  return (
    <EntityChooser
      label="Customer"
      placeholder="Search customer name or number"
      emptyLabel="No matching customers"
      noneLabel="Choose a customer to score"
      options={options}
      value={value}
      onChange={onChange}
    />
  );
}
