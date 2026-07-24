"use client";
import KPICard from "../../components/KPICard";

export default function InvoiceAging() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Invoice Aging</h1>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <KPICard title="Current" value="$0.00" subtitle="0-30 days" />
        <KPICard title="31-60 Days" value="$0.00" />
        <KPICard title="61-90 Days" value="$0.00" />
        <KPICard title="90+ Days" value="$0.00" />
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <p className="text-m-text-muted">Connect aging data to view invoice aging buckets.</p>
      </div>
    </div>
  );
}