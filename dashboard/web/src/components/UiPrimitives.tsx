import type { ReactNode } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { PLATFORM_COLORS } from "../api";

export function PlatformDot({ platform }: { platform: string }) {
  const color = PLATFORM_COLORS[platform] ?? "#525866";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16181D]">
      <span
        className="h-2 w-2 rounded-full shrink-0"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      {platform}
    </span>
  );
}

export function FilterSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1 min-w-[120px]">
      <label htmlFor={id} className="text-[11px] font-medium text-[#525866]">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-lg border border-[#D9D7CE] bg-white px-2.5 text-[13px] text-[#16181D] transition-colors hover:border-[#B8B5A9] focus:border-[#1D4ED8]"
      >
        <option value="All">All {label.toLowerCase()}s</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}

export interface MetricCell {
  label: string;
  value: string;
  detail: string;
}

export function MetricStrip({ items }: { items: MetricCell[] }) {
  return (
    <section
      aria-label="Key metrics"
      className="panel grid grid-cols-1 divide-y divide-[#ECEAE2] sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4"
    >
      {items.map((item) => (
        <div key={item.label} className="px-5 py-4">
          <div className="text-[12px] font-medium text-[#525866]">{item.label}</div>
          <div className="tabular mt-1.5 text-[24px] font-semibold tracking-[-0.025em] text-[#16181D] leading-tight">
            {item.value}
          </div>
          <div className="tabular mt-1 text-[12px] text-[#697080]">{item.detail}</div>
        </div>
      ))}
    </section>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#16181D]">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-[12.5px] text-[#697080]">{subtitle}</p>
          ) : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({
  title,
  message,
  onReset,
}: {
  title: string;
  message: string;
  onReset?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#D6D4CA] bg-[#FAFAF7] px-6 py-10 text-center">
      <p className="text-[14px] font-medium text-[#16181D]">{title}</p>
      <p className="mt-1 max-w-md text-[13px] text-[#697080]">{message}</p>
      {onReset ? (
        <button
          type="button"
          onClick={onReset}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#D4D2C8] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#16181D] hover:bg-[#F3F2EC]"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Reset filters
        </button>
      ) : null}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F0C9C5] bg-[#FDF4F3] px-4 py-3 text-[13px] text-[#8E2A22]"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span>{message}</span>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-[#E5B3AD] bg-white px-2.5 py-1 text-[12px] font-medium text-[#8E2A22] hover:bg-[#FBEAE8]"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function PanelSkeleton({ height = 280 }: { height?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading data">
      <div className="skeleton h-4 w-44" />
      <div className="skeleton w-full" style={{ height: `${height}px` }} />
    </div>
  );
}
