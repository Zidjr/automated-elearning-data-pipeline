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
  PLATFORM_COLORS,
  QUALITY_COLORS,
} from "../api";
import { EChart } from "../components/EChart";
import {
  EmptyState,
  ErrorBanner,
  FilterSelect,
  MetricStrip,
  Panel,
  PanelSkeleton,
} from "../components/UiPrimitives";
import type { FilterOptions, PricingQualityData } from "../types";

const QUALITY_TIERS = ["Premium", "High", "Medium", "Low", "Unrated"] as const;

export function PricingQualityView({ filterOptions }: { filterOptions: FilterOptions | null }) {
  const [platform, setPlatform] = useState("All");
  const [domain, setDomain] = useState("All");
  const [level, setLevel] = useState("All");
  const [data, setData] = useState<PricingQualityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const hasFilter = platform !== "All" || domain !== "All" || level !== "All";

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    apiFetch<PricingQualityData>(
      "/api/pricing-quality",
      { platform, domain, level },
      controller.signal,
    )
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to load pricing and quality data.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [platform, domain, level, reloadKey]);

  const summary = useMemo(() => {
    const tiers = data?.pricing_tiers ?? [];
    const totalCourses = tiers.reduce((acc, t) => acc + t.course_count, 0);
    const freeCount = tiers.find((t) => t.price_category === "Free")?.course_count ?? 0;
    const subCount = tiers.reduce((acc, t) => acc + t.subscription_count, 0);
    const premiumQuality = (data?.quality_by_platform ?? [])
      .filter((q) => q.quality_tier === "Premium")
      .reduce((acc, q) => acc + q.course_count, 0);
    const bestValueTier = [...tiers]
      .filter((t) => t.avg_value_score !== null)
      .sort((a, b) => (b.avg_value_score ?? 0) - (a.avg_value_score ?? 0))[0];

    return {
      totalCourses,
      freePct: totalCourses ? (freeCount / totalCourses) * 100 : 0,
      subPct: totalCourses ? (subCount / totalCourses) * 100 : 0,
      premiumQuality,
      premiumPct: totalCourses ? (premiumQuality / totalCourses) * 100 : 0,
      bestValueTier: bestValueTier?.price_category ?? "N/A",
      bestValueScore: bestValueTier?.avg_value_score ?? null,
    };
  }, [data]);

  const pricingOption = useMemo<echarts.EChartsOption>(() => {
    const rows = (data?.pricing_tiers ?? []).filter((r) => r.price_category !== "Unknown");
    return {
      animationDuration: 260,
      grid: { left: 58, right: 56, top: 52, bottom: 32 },
      legend: {
        top: 0,
        left: "center",
        textStyle: { color: "#525866", fontSize: 12 },
        itemWidth: 12,
        itemHeight: 8,
      },
      tooltip: {
        trigger: "axis",
        backgroundColor: "#16181D",
        borderWidth: 0,
        textStyle: { color: "#FFFFFF", fontSize: 12 },
      },
      xAxis: {
        type: "category",
        data: rows.map((r) => r.price_category),
        axisLine: { lineStyle: { color: "#DCDAD0" } },
        axisTick: { show: false },
        axisLabel: { color: "#2C303A", fontSize: 12 },
      },
      yAxis: [
        {
          type: "value",
          name: "Offerings",
          nameGap: 14,
          nameTextStyle: { color: "#697080", fontSize: 11, align: "left" },
          axisLabel: { color: "#697080", fontSize: 11, formatter: (v: number) => formatCompact(v) },
          splitLine: { lineStyle: { color: "#EEEDE7" } },
        },
        {
          type: "value",
          name: "Avg Rating",
          nameGap: 14,
          min: 0,
          max: 5,
          nameTextStyle: { color: "#697080", fontSize: 11, align: "right" },
          axisLabel: { color: "#697080", fontSize: 11 },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "Offerings",
          type: "bar",
          barMaxWidth: 42,
          data: rows.map((r) => r.course_count),
          itemStyle: { color: "#0F766E", borderRadius: [4, 4, 0, 0] },
        },
        {
          name: "Avg Rating",
          type: "line",
          yAxisIndex: 1,
          smooth: false,
          symbol: "circle",
          symbolSize: 8,
          data: rows.map((r) => r.avg_rating),
          lineStyle: { color: "#1D4ED8", width: 2.5 },
          itemStyle: { color: "#1D4ED8", borderColor: "#FFFFFF", borderWidth: 1.5 },
        },
      ],
    };
  }, [data]);

  const qualityOption = useMemo<echarts.EChartsOption>(() => {
    const rows = data?.quality_by_platform ?? [];
    const platforms = Array.from(new Set(rows.map((r) => r.platform)));
    const lookup = new Map<string, number>();
    for (const r of rows) {
      lookup.set(`${r.platform}::${r.quality_tier}`, r.pct_of_platform);
    }

    return {
      animationDuration: 260,
      grid: { left: 84, right: 20, top: 38, bottom: 26 },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: "#525866", fontSize: 11.5 },
        itemWidth: 10,
        itemHeight: 10,
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#16181D",
        borderWidth: 0,
        textStyle: { color: "#FFFFFF", fontSize: 12 },
        valueFormatter: (v: unknown) => `${Number(v ?? 0).toFixed(1)}%`,
      },
      xAxis: {
        type: "value",
        max: 100,
        axisLabel: { color: "#697080", fontSize: 11, formatter: "{value}%" },
        splitLine: { lineStyle: { color: "#EEEDE7" } },
      },
      yAxis: {
        type: "category",
        data: platforms,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#2C303A", fontSize: 12.5, fontWeight: 500 },
      },
      series: QUALITY_TIERS.map((tier) => ({
        name: tier,
        type: "bar",
        stack: "share",
        barMaxWidth: 28,
        itemStyle: { color: QUALITY_COLORS[tier] },
        data: platforms.map((p) => lookup.get(`${p}::${tier}`) ?? 0),
      })),
    };
  }, [data]);

  const scatterOption = useMemo<echarts.EChartsOption>(() => {
    const points = data?.value_scatter ?? [];
    const platforms = ["Udemy", "Coursera", "Udacity"].filter((p) =>
      points.some((pt) => pt.platform === p),
    );
    const minPrice = points.reduce(
      (acc, pt) => (pt.price_egp > 0 && pt.price_egp < acc ? pt.price_egp : acc),
      Infinity,
    );
    const minRatingVal = points.reduce(
      (acc, pt) => (pt.rating < acc ? pt.rating : acc),
      Infinity,
    );
    const xAxisMin = Number.isFinite(minPrice)
      ? Math.max(10, Math.pow(10, Math.floor(Math.log10(minPrice))))
      : 10;
    const yAxisMin = Number.isFinite(minRatingVal)
      ? Math.max(0, Math.floor((minRatingVal - 0.25) * 2) / 2)
      : 0;

    return {
      animationDuration: 260,
      grid: { left: 56, right: 42, top: 36, bottom: 42 },
      legend: {
        top: 0,
        right: 8,
        textStyle: { color: "#525866", fontSize: 12 },
      },
      tooltip: {
        trigger: "item",
        backgroundColor: "#16181D",
        borderWidth: 0,
        textStyle: { color: "#FFFFFF", fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data?: { meta?: PricingQualityData["value_scatter"][number] } };
          const m = p.data?.meta;
          if (!m) return "";
          return [
            `<div style="font-weight:600;max-width:280px;white-space:normal">${escapeHtml(m.title)}</div>`,
            `<div style="color:#CBD5E1;margin-top:2px">${escapeHtml(m.platform)} · ${escapeHtml(m.domain_name)}</div>`,
            `<div style="margin-top:4px">Price: <b>${formatEgp(m.price_egp)}</b> · Rating: <b>${formatRating(m.rating)}</b></div>`,
            `<div>Enrollments: <b>${formatInt(m.enrolled_students)}</b> · Value Score: <b>${m.value_score?.toFixed(2) ?? "N/A"}</b></div>`,
          ].join("");
        },
      },
      xAxis: {
        type: "log",
        name: "Price (EGP, log scale)",
        nameLocation: "middle",
        nameGap: 26,
        nameTextStyle: { color: "#525866", fontSize: 11.5 },
        min: xAxisMin,
        axisLabel: { color: "#697080", fontSize: 11, formatter: (v: number) => `EGP ${formatCompact(v)}` },
        splitLine: { lineStyle: { color: "#EEEDE7" } },
      },
      yAxis: {
        type: "value",
        name: "Rating",
        min: yAxisMin,
        max: 5.15,
        nameTextStyle: { color: "#525866", fontSize: 11.5 },
        axisLabel: { color: "#697080", fontSize: 11 },
        splitLine: { lineStyle: { color: "#EEEDE7" } },
      },
      series: platforms.map((plat) => ({
        name: plat,
        type: "scatter",
        symbolSize: (val: number[]) => {
          const enrolled = val[2] ?? 1000;
          return Math.max(8, Math.min(28, Math.log10(enrolled + 10) * 4.5));
        },
        itemStyle: {
          color: PLATFORM_COLORS[plat] ?? "#525866",
          opacity: 0.72,
          borderColor: "#FFFFFF",
          borderWidth: 1,
        },
        data: points
          .filter((pt) => pt.platform === plat)
          .map((pt) => ({
            value: [pt.price_egp, pt.rating, pt.enrolled_students],
            meta: pt,
          })),
      })),
    };
  }, [data]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-[#16181D]">
          Pricing & Quality Tiers
        </h1>
        <p className="mt-0.5 text-[13.5px] text-[#525866]">
          Powered by <code className="rounded bg-[#EFEFE9] px-1.5 py-0.5 text-[12px]">sem_pricing_analysis</code> and{" "}
          <code className="rounded bg-[#EFEFE9] px-1.5 py-0.5 text-[12px]">sem_course_quality_tiers</code>. Tiers: Free (0), Cheap (&lt;500), Medium (500 to 1,999), Expensive (2,000 to 4,999), Premium (5,000+ EGP).
        </p>
      </div>

      <section aria-label="Pricing filters" className="panel p-4">
        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect
            id="pq-platform"
            label="Platform"
            value={platform}
            options={filterOptions?.platforms ?? []}
            onChange={setPlatform}
          />
          <FilterSelect
            id="pq-domain"
            label="Domain"
            value={domain}
            options={filterOptions?.domains ?? []}
            onChange={setDomain}
          />
          <FilterSelect
            id="pq-level"
            label="Level"
            value={level}
            options={filterOptions?.levels ?? []}
            onChange={setLevel}
          />
          {hasFilter ? (
            <button
              type="button"
              onClick={() => {
                setPlatform("All");
                setDomain("All");
                setLevel("All");
              }}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#D4D2C8] bg-[#F7F6F2] px-3 text-[12.5px] font-medium text-[#16181D] hover:bg-[#ECEAE2]"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Reset
            </button>
          ) : null}
        </div>
      </section>

      {error ? <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}

      {loading && !data ? (
        <div className="panel p-5">
          <PanelSkeleton height={320} />
        </div>
      ) : data && summary.totalCourses === 0 ? (
        <EmptyState
          title="No offerings match these pricing filters"
          message="Reset the platform, domain, or level filters to view the EGP pricing tiers."
          onReset={() => {
            setPlatform("All");
            setDomain("All");
            setLevel("All");
          }}
        />
      ) : data ? (
        <>
          <MetricStrip
            items={[
              {
                label: "Free Catalog Share",
                value: `${summary.freePct.toFixed(1)}%`,
                detail: `Out of ${formatInt(summary.totalCourses)} matching offerings`,
              },
              {
                label: "Premium Quality Offerings",
                value: formatInt(summary.premiumQuality),
                detail: `${summary.premiumPct.toFixed(1)}% (rating ≥4.5, ≥1k learners, ≥1% reviews)`,
              },
              {
                label: "Subscription Share",
                value: `${summary.subPct.toFixed(1)}%`,
                detail: "Monthly subscription vs one-time purchase",
              },
              {
                label: "Highest Value-Score Tier",
                value: summary.bestValueTier,
                detail: summary.bestValueScore !== null ? `Avg value score ${summary.bestValueScore.toFixed(2)}` : "No paid offerings",
              },
            ]}
          />

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Panel
              title="Offerings Volume & Average Rating by EGP Price Tier"
              subtitle="Volume distribution alongside mean learner ratings across price brackets."
              className="xl:col-span-7"
            >
              <EChart
                option={pricingOption}
                height={300}
                ariaLabel="Dual axis bar and line chart showing course count and average rating per EGP price category"
              />
            </Panel>

            <Panel
              title="Quality Tier Composition by Platform"
              subtitle="100% stacked share of Premium, High, Medium, Low, and Unrated courses."
              className="xl:col-span-5"
            >
              <EChart
                option={qualityOption}
                height={300}
                ariaLabel="100% stacked horizontal bar chart of course quality tiers per platform"
              />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Panel
              title="Price (EGP) vs Rating Efficiency (Top Enrolled Courses)"
              subtitle="Bubble area scales with total enrollments (up to 60 top paid courses per platform)."
              className="xl:col-span-6"
            >
              <EChart
                option={scatterOption}
                height={310}
                ariaLabel="Scatter plot comparing log EGP price against course rating sized by enrollments"
              />
            </Panel>

            <Panel
              title="EGP Pricing Economics Table"
              subtitle="Full breakdown across price tiers including hourly cost and purchase model mix."
              className="xl:col-span-6"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#E7E5DD] text-[11.5px] font-medium text-[#525866]">
                      <th className="pb-2.5 pr-2">Price Tier</th>
                      <th className="pb-2.5 px-2 text-right">Offerings</th>
                      <th className="pb-2.5 px-2 text-right">Share</th>
                      <th className="pb-2.5 px-2 text-right">Avg EGP</th>
                      <th className="pb-2.5 px-2 text-right">EGP / Hr</th>
                      <th className="pb-2.5 px-2 text-right">Avg Rating</th>
                      <th className="pb-2.5 pl-2 text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EFE9] tabular">
                    {data.pricing_tiers.map((row) => (
                      <tr key={row.price_category} className="hover:bg-[#FAFAF7]">
                        <td className="py-2.5 pr-2 font-medium text-[#16181D]">
                          {row.price_category}
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#2C303A]">
                          {formatInt(row.course_count)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#697080]">
                          {row.pct_of_total.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#2C303A]">
                          {formatEgp(row.avg_price_egp)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#2C303A]">
                          {row.avg_cost_per_hour_egp !== null ? formatEgp(row.avg_cost_per_hour_egp) : "N/A"}
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#2C303A]">
                          {formatRating(row.avg_rating)}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-medium text-[#0F766E]">
                          {row.avg_value_score !== null ? row.avg_value_score.toFixed(2) : "N/A"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </>
      ) : null}
    </div>
  );
}
