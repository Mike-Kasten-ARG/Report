"use client";

import { Fragment } from "react";
import { UiLoading } from "./UiStates";
import { useTheme } from "./ThemeProvider";

interface ChartContainerProps {
  title: string;
  children: React.ReactNode;
  loading?: boolean;
}

export default function ChartContainer({ title, children, loading }: ChartContainerProps) {
  const { appearance, themeId } = useTheme();
  return (
    <div className="bg-m-card rounded-xl p-5 border border-m-border min-w-0 overflow-hidden">
      <h3 className="text-sm font-semibold tracking-tight text-m-text mb-4">{title}</h3>
      {loading ? (
        <UiLoading label={"Loading " + title} />
      ) : (
        <Fragment key={appearance + "-" + themeId}>{children}</Fragment>
      )}
    </div>
  );
}
