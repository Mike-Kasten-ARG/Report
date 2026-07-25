"use client";

interface KPICardProps {
  title: string;
  value: string;
  trend?: string;
  trendUp?: boolean;
  subtitle?: string;
}

export default function KPICard({ title, value, trend, trendUp, subtitle }: KPICardProps) {
  return (
    <div className="bg-m-card rounded-lg p-5 border border-m-border hover:border-m-accent/50 transition-colors">
      <p className="text-sm text-m-text-muted mb-1">{title}</p>
      <p className="text-2xl font-bold text-white">{value}</p>
      {trend && (
        <p className={`text-sm mt-1 ${trendUp ? "text-green-400" : "text-red-400"}`}>
          {trendUp ? "→" : "↓"} {trend}
        </p>
      )}
      {subtitle && <p className="text-xs text-m-text-muted mt-1">{subtitle}</p>}
    </div>
  );
}
