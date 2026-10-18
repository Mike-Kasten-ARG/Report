"use client";

import React, { createContext, useContext } from "react";

const DemoModeHintContext = createContext(false);

export function DemoModeHintProvider({
  value,
  children,
}: {
  value: boolean;
  children: React.ReactNode;
}) {
  return <DemoModeHintContext.Provider value={!!value}>{children}</DemoModeHintContext.Provider>;
}

export function useDemoModeHint() {
  return useContext(DemoModeHintContext);
}
