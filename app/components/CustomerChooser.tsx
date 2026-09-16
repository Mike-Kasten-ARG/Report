"use client";

import EntityChooser from "./EntityChooser";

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
  const options = (customers || []).map(function (row) {
    return { id: row.cust, name: row.name, sub: row.cust };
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
