"use client";

import EntityChooser from "./EntityChooser";

type SalespersonOption = {
  salesman: string;
  name: string;
  code?: string;
};

export default function SalespersonChooser({
  salespeople,
  value,
  onChange,
}: {
  salespeople: SalespersonOption[];
  value: string;
  onChange: (salesman: string) => void;
}) {
  const options = (salespeople || []).map(function (row) {
    const code = row.code && row.code !== row.name ? row.code : "";
    return { id: row.salesman, name: row.name, sub: code };
  });
  return (
    <EntityChooser
      label="Salesperson"
      placeholder="Search salesperson name or code"
      emptyLabel="No matching salespeople"
      noneLabel="Choose a salesperson to score"
      options={options}
      value={value}
      onChange={onChange}
    />
  );
}
