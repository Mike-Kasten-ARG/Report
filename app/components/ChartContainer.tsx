"use client";

interface ChartContainerProps {
  title: string;
  children: React.ReactNode;
  loading?: boolean;
}

export default function ChartContainer({ title, children, loading }: ChartContainerProps) {
  return (
    <div className="bg-m-card rounded-lg p-5 border border-m-border">
      <h3 className="text-sm font-medium text-m-text-muted mb-4">{title}</h3>
      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
