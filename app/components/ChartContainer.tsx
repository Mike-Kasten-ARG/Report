"use client";

interface ChartContainerProps {
  title: string;
  children: React.ReactNode;
  loading?: boolean;
}

export default function ChartContainer({ title, children, loading }: ChartContainerProps) {
  return (
    <div className="bg-dark-card rounded-lg p-5 border border-dark-border">
      <h3 className="text-sm font-medium text-dark-text mb-4">{title}</h3>
      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#c2185b]"></div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}