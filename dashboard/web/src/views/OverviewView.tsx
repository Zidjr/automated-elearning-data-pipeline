import { useEffect, useMemo, useState } from "react";
import type * as echarts from "echarts";
import { RotateCcw } from "lucide-react";
import {
  apiFetch,
  escapeHtml,
  formatCompact,
  formatEgp,
  formatInt,
  formatRating,
  titleCaseOffering,
} from "../api";
import { EChart } from "../components/EChart";
import {
  EmptyState,
  ErrorBanner,
  FilterSelect,
  MetricStrip,
  Panel,
  PanelSkeleton,
  PlatformDot,
} from "../components/UiPrimitives";
import type { FilterOptions, OverviewData, OverviewFilters } from "../types";

const INITIAL_FILTERS: OverviewFilters = {
  platform: "All",
  domain: "All",
  level: "All",
  language: "All",
  price_category: "All",
};

export function OverviewView({
  filterOptions,
  totalWarehouseCourses,
}: {
  filterOptions: FilterOptions | null;
  totalWarehouseCourses: number | null;
}) {
  const [filters, setFilters] = useState<OverviewFilters>(INITIAL_FILTERS);
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const hasActiveFilter = Object.values(filters).some((v) => v !== "All");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    apiFetch<OverviewData>("/api/overview", { ...filters }, controller.signal)
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to load overview metrics.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [filters, reloadKey]);

  const topDomains = useMemo(() => (data?.domains ?? []).slice(0, 10), [data]);

  const domainsOption = useMemo<echarts.EChartsOption>(() => {
    const rows = [...topDomains].reverse();
    return {
      animationDuration: 260,
      grid: { left: 168, right: 64, top: 10, bottom: 26 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#16181D",
        borderWidth: 0,
        textStyle: { color: "#FFFFFF", fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const item = arr[0] as { dataIndex?: number };
          const d = rows[item?.dataIndex ?? 0];
          if (!d) return "";
          return [
            `<div style="font-weight:600;margin-bottom:4px">${escapeHtml(d.domain_name)}</div>`,
            `Enrollments: <b>${formatInt(d.total_enrolled)}</b>`,
            `<br/>Offerings: <b>${formatInt(d.total_courses)}</b>`,
            `<br/>Avg Rating: <b>${formatRating(d.avg_rating)}</b> · Avg Price: <b>${formatEgp(d.avg_price_egp)}</b>`,
          ].join("");
        },
      },
      xAxis: {
        type: "value",
        axisLabel: {
          color: "#697080",
          fontSize: 11,
          formatter: (v: number) => formatCompact(v),
        },
        splitLine: { lineStyle: { color: "#EEEDE7" } },
      },
      yAxis: {
        type: "category",
        data: rows.map((d) => d.domain_name),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: "#2C303A",
          fontSize: 12,
          width: 158,
          overflow: "truncate",
        },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 20,
          data: rows.map((d) => ({
            value: d.total_enrolled,
            itemStyle: {
              color: filters.domain === d.domain_name ? "#1D4ED8" : "#0F766E",
              borderRadius: [0, 4, 4, 0],
            },
          })),
          label: {
            show: true,
            position: "right",
            color: "#525866",
            fontSize: 11,
            formatter: (p: { value?: unknown }) => formatCompact(Number(p.value ?? 0)),
          },
        },
      ],
    };
  }, [topDomains, filters.domain]);

  const offeringTypeOption = useMemo<echarts.EChartsOption>(() => {
    const rows = [...(data?.offering_types ?? [])].slice(0, 6).reverse();
    return {
      animationDuration: 260,
      grid: { left: 138, right: 64, top: 10, bottom: 26 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#16181D",
        borderWidth: 0,
        textStyle: { color: "#FFFFFF", fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const item = arr[0] as { dataIndex?: number };
          const o = rows[item?.dataIndex ?? 0];
          if (!o) return "";
          return `<b>${escapeHtml(titleCaseOffering(o.offering_type))}</b><br/>Enrollments: ${formatInt(o.total_enrolled)}<br/>Offerings: ${formatInt(o.total_courses)}<br/>Avg Price: ${formatEgp(o.avg_price_egp)}`;
        },
      },
      xAxis: {
        type: "value",
        axisLabel: {
          color: "#697080",
          fontSize: 11,
          formatter: (v: number) => formatCompact(v),
        },
        splitLine: { lineStyle: { color: "#EEEDE7" } },
      },
      yAxis: {
        type: "category",
        data: rows.map((o) => titleCaseOffering(o.offering_type)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#2C303A", fontSize: 12 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 20,
          data: rows.map((o) => ({
            value: o.total_enrolled,
            itemStyle: { color: "#1D4ED8", borderRadius: [0, 4, 4, 0] },
          })),
          label: {
            show: true,
            position: "right",
            color: "#525866",
            fontSize: 11,
            formatter: (p: { value?: unknown }) => formatCompact(Number(p.value ?? 0)),
          },
        },
      ],
    };
  }, [data]);

  const ratingOption = useMemo<echarts.EChartsOption>(() => {
    const rows = data?.rating_distribution ?? [];
    return {
      animationDuration: 260,
      grid: { left: 54, right: 18, top: 20, bottom: 32 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#16181D",
        borderWidth: 0,
        textStyle: { color: "#FFFFFF", fontSize: 12 },
      },
      xAxis: {
        type: "category",
        data: rows.map((r) => r.bucket),
        axisLine: { lineStyle: { color: "#DCDAD0" } },
        axisTick: { show: false },
        axisLabel: { color: "#525866", fontSize: 11.5 },
      },
      yAxis: {
        type: "value",
        axisLabel: {
          color: "#697080",
          fontSize: 11,
          formatter: (v: number) => formatCompact(v),
        },
        splitLine: { lineStyle: { color: "#EEEDE7" } },
      },
      series: [
        {
          name: "Offerings",
          type: "bar",
          barMaxWidth: 38,
          data: rows.map((r) => ({
            value: r.count,
            itemStyle: {
              color:
                r.bucket === "4.5-5.0"
                  ? "#0F766E"
                  : r.bucket === "4.0-4.5"
                    ? "#1D4ED8"
                    : r.bucket === "Unrated"
                      ? "#CBD5E1"
                      : "#64748B",
              borderRadius: [4, 4, 0, 0],
            },
          })),
          label: {
            show: true,
            position: "top",
            color: "#525866",
            fontSize: 11,
            formatter: (p: { value?: unknown }) => formatCompact(Number(p.value ?? 0)),
          },
        },
      ],
    };
  }, [data]);

  const handleDomainClick = (params: echarts.ECElementEvent) => {
    const clicked = String(params.name ?? "");
    if (!clicked) return;
    setFilters((prev) => ({
      ...prev,
      domain: prev.domain === clicked ? "All" : clicked,
    }));
  };

  const kpis = data?.kpis;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-[#16181D]">
            Catalog Overview
          </h1>
          <p className="mt-0.5 text-[13.5px] text-[#525866]">
            Unified Coursera, Udemy, and Udacity Star Schema metrics reconciled live from DuckDB. All prices in EGP.
          </p>
        </div>
        {kpis && totalWarehouseCourses !== null ? (
          <div className="tabular text-[12.5px] text-[#525866]">
            Showing <span className="font-semibold text-[#16181D]">{formatInt(kpis.total_courses)}</span> of{" "}
            {formatInt(totalWarehouseCourses)} offerings
          </div>
        ) : null}
      </div>

      {/* Cross-filter bar */}
      <section aria-label="Catalog filters" className="panel p-4">
        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect
            id="ov-platform"
            label="Platform"
            value={filters.platform}
            options={filterOptions?.platforms ?? []}
            onChange={(platform) => setFilters((p) => ({ ...p, platform }))}
          />
          <FilterSelect
            id="ov-domain"
            label="Domain"
            value={filters.domain}
            options={filterOptions?.domains ?? []}
            onChange={(domain) => setFilters((p) => ({ ...p, domain }))}
          />
          <FilterSelect
            id="ov-level"
            label="Level"
            value={filters.level}
            options={filterOptions?.levels ?? []}
            onChange={(level) => setFilters((p) => ({ ...p, level }))}
          />
          <FilterSelect
            id="ov-language"
            label="Language"
            value={filters.language}
            options={(filterOptions?.languages ?? []).slice(0, 20)}
            onChange={(language) => setFilters((p) => ({ ...p, language }))}
          />
          <FilterSelect
            id="ov-price"
            label="Price tier"
            value={filters.price_category}
            options={filterOptions?.price_categories ?? []}
            onChange={(price_category) => setFilters((p) => ({ ...p, price_category }))}
          />
          {hasActiveFilter ? (
            <button
              type="button"
              onClick={() => setFilters(INITIAL_FILTERS)}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#D4D2C8] bg-[#F7F6F2] px-3 text-[12.5px] font-medium text-[#16181D] transition-colors hover:bg-[#ECEAE2]"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Reset
            </button>
          ) : null}
        </div>
      </section>

      {error ? (
        <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : null}

      {loading && !data ? (
        <div className="space-y-4">
          <div className="panel p-5">
            <PanelSkeleton height={64} />
          </div>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="panel p-5 xl:col-span-7">
              <PanelSkeleton height={300} />
            </div>
            <div className="panel p-5 xl:col-span-5">
              <PanelSkeleton height={300} />
            </div>
          </div>
        </div>
      ) : kpis && kpis.total_courses === 0 ? (
        <EmptyState
          title="No offerings match this filter combination"
          message="Try broadening the platform, language, or price tier selection to restore matching courses."
          onReset={() => setFilters(INITIAL_FILTERS)}
        />
      ) : kpis && data ? (
        <>
          <MetricStrip
            items={[
              {
                label: "Unified Offerings",
                value: formatInt(kpis.total_courses),
                detail: `${formatInt(kpis.free_courses)} free · ${data.platforms.length} platform${data.platforms.length === 1 ? "" : "s"}`,
              },
              {
                label: "Total Enrollments",
                value: formatCompact(kpis.total_enrolled),
                detail: `${formatInt(kpis.total_enrolled)} learner seats`,
              },
              {
                label: "Enrollment-Weighted Rating",
                value: kpis.weighted_avg_rating !== null ? `${formatRating(kpis.weighted_avg_rating)} / 5` : "N/A",
                detail: `${kpis.pct_high_rated.toFixed(1)}% rated 4.5 or higher`,
              },
              {
                label: "Median Cost per Hour",
                value: kpis.median_cost_per_hour_egp !== null ? formatEgp(kpis.median_cost_per_hour_egp, 2) : "N/A",
                detail: `Median course ${formatEgp(kpis.median_price_egp)} · Avg ${kpis.avg_duration_hours?.toFixed(1) ?? "N/A"} hrs`,
              },
            ]}
          />

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Panel
              title="Top Knowledge Domains by Enrollment"
              subtitle="Click any bar to cross-filter the entire overview by domain."
              className="xl:col-span-7"
            >
              <EChart
                option={domainsOption}
                height={330}
                onItemClick={handleDomainClick}
                ariaLabel="Horizontal bar chart of top domains by total student enrollment"
              />
            </Panel>

            <Panel
              title="Platform Performance Comparison"
              subtitle="Reconciled platform totals from fact_offerings and sem_platform_performance."
              className="xl:col-span-5"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E7E5DD] text-[11.5px] font-medium text-[#525866]">
                      <th className="pb-2.5 pr-3">Platform</th>
                      <th className="pb-2.5 px-2 text-right">Offerings</th>
                      <th className="pb-2.5 px-2 text-right">Enrollments</th>
                      <th className="pb-2.5 px-2 text-right">Avg Rating</th>
                      <th className="pb-2.5 pl-2 text-right">Median Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EFE9] tabular">
                    {data.platforms.map((p) => (
                      <tr key={p.platform} className="hover:bg-[#FAFAF7]">
                        <td className="py-3 pr-3">
                          <PlatformDot platform={p.platform} />
                          <div className="mt-0.5 text-[11.5px] text-[#697080]">
                            Avg {p.avg_duration_hours?.toFixed(1) ?? "N/A"} hrs · {p.pct_high_rated?.toFixed(1) ?? "0.0"}% rated 4.5+
                          </div>
                        </td>
                        <td className="py-3 px-2 text-right font-medium text-[#16181D] whitespace-nowrap">
                          {formatInt(p.total_courses)}
                        </td>
                        <td className="py-3 px-2 text-right text-[#2C303A] whitespace-nowrap">
                          {formatCompact(p.total_enrolled)}
                        </td>
                        <td className="py-3 px-2 text-right text-[#2C303A] whitespace-nowrap">
                          {formatRating(p.avg_rating)}
                        </td>
                        <td className="py-3 pl-2 text-right font-medium text-[#16181D] whitespace-nowrap">
                          {formatEgp(p.median_price_egp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 rounded-lg bg-[#F7F6F2] px-3.5 py-2.5 text-[12px] text-[#525866]">
                <span className="font-medium text-[#16181D]">Pricing note:</span> Udemy uses one-time course pricing (median{" "}
                <span className="tabular font-medium text-[#16181D]">EGP 350</span>), while Coursera (
                <span className="tabular font-medium text-[#16181D]">EGP 1,000/mo</span>) and Udacity (
                <span className="tabular font-medium text-[#16181D]">EGP 12,700/mo</span>) use monthly subscriptions.
              </div>
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Panel
              title="Enrollments by Offering Format"
              subtitle="Direct comparison of learner demand across courses, specializations, and nanodegrees."
              className="xl:col-span-6"
            >
              <EChart
                option={offeringTypeOption}
                height={260}
                ariaLabel="Horizontal bar chart of total enrollments by offering type"
              />
            </Panel>

            <Panel
              title="Rating Distribution Across Filtered Catalog"
              subtitle="Offering counts grouped by learner rating band (0 to 5 scale)."
              className="xl:col-span-6"
            >
              <EChart
                option={ratingOption}
                height={260}
                ariaLabel="Bar chart of course counts by rating band"
              />
            </Panel>
          </div>
        </>
      ) : null}
    </div>
  );
}
