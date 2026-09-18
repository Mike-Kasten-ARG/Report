import type { ReactNode } from "react";

export default function CrmPageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike CRM</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">{title}</h1>
      {children ? <div className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">{children}</div> : null}
    </>
  );
}
