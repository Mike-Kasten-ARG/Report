"use client";

import EntityChooser from "./EntityChooser";
import { overlaySalesmanCode, overlaySalesmanName } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";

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
  const { enabled: demoMode } = useDemoMode();
  const options = (salespeople || []).map(function (row) {
    const rawCode = row.code && row.code !== row.name ? row.code : "";
    const name = demoMode ? overlaySalesmanName(row.salesman || row.name) : row.name;
    const code = demoMode && rawCode ? overlaySalesmanCode(rawCode) : rawCode;
    return { id: row.salesman, name: name, sub: code };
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
