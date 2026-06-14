import { useEffect, useMemo, useState } from "react";
import type * as echarts from "echarts";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { apiFetch, escapeHtml, formatCompact, formatInt, formatRating } from "../api";
import { EChart } from "../components/EChart";
import {
  EmptyState,
  ErrorBanner,
  FilterSelect,
  MetricStrip,
  Panel,
  PanelSkeleton,
} from "../components/UiPrimitives";
import type { FilterOptions, InstructorsData } from "../types";

const LEVELS_ORDER = ["Beginner", "Intermediate", "Advanced", "All Levels", "Unknown"];

export function InstructorsView({ filterOptions }: { filterOptions: FilterOptions | null }) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("All");
  const [minCourses, setMinCourses] = useState(2);
  const [sortBy, setSortBy] = useState("total_students");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<InstructorsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    apiFetch<InstructorsData>(
      "/api/instructors",
      {
        search,
        platform,
        min_courses: minCourses,
        sort_by: sortBy,
        page,
        page_size: 15,
      },
      controller.signal,
    )
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to load instructor rankings.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [search, platform, minCourses, sortBy, page, reloadKey]);

  const heatmapOption = useMemo<echarts.EChartsOption>(() => {
    const cells = (data?.domain_level_matrix ?? []).filter((c) => c.domain_name !== "Other");
    const domainTotals = new Map<string, number>();
    for (const c of cells) {
      domainTotals.set(c.domain_name, (domainTotals.get(c.domain_name) ?? 0) + c.course_count);
    }
    const topDomains = Array.from(domainTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name]) => name)
      .reverse();

    const levels = LEVELS_ORDER.filter((lv) => cells.some((c) => c.level === lv));
    const lookup = new Map<string, InstructorsData["domain_level_matrix"][number]>();
    for (const c of cells) {
      lookup.set(`${c.domain_name}::${c.level}`, c);
    }

    const seriesData: Array<[number, number, number, number]> = [];
    let maxLog = 1;
    topDomains.forEach((dom, yIdx) => {
      levels.forEach((lv, xIdx) => {
        const hit = lookup.get(`${dom}::${lv}`);
        const count = hit?.course_count ?? 0;
        const intensity = count > 0 ? Number(Math.log10(count + 1).toFixed(2)) : 0;
        if (intensity > maxLog) maxLog = intensity;
        seriesData.push([xIdx, yIdx, intensity, count]);
      });
    });

    return {
      animationDuration: 240,
      grid: { left: 164, right: 20, top: 12, bottom: 54 },
      tooltip: {
        position: "top",
        backgroundColor: "#16181D",
        borderWidth: 0,
        textStyle: { color: "#FFFFFF", fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { value?: [number, number, number, number] };
          const [xIdx, yIdx] = p.value ?? [0, 0, 0, 0];
          const dom = topDomains[yIdx];
          const lv = levels[xIdx];
          const hit = lookup.get(`${dom}::${lv}`);
          if (!hit) return `<b>${escapeHtml(dom)}</b> · ${escapeHtml(lv)}<br/>0 offerings`;
          return [
            `<b>${escapeHtml(dom)}</b> · ${escapeHtml(lv)}`,
            `<br/>Offerings: <b>${formatInt(hit.course_count)}</b>`,
            `<br/>Enrollments: <b>${formatCompact(hit.total_enrolled)}</b>`,
            `<br/>Avg Rating: <b>${formatRating(hit.avg_rating)}</b>`,
          ].join("");
        },
      },
      xAxis: {
        type: "category",
        data: levels,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#2C303A", fontSize: 11.5 },
        splitArea: { show: true, areaStyle: { color: ["#FAFAF7", "#FFFFFF"] } },
      },
      yAxis: {
        type: "category",
        data: topDomains,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#2C303A", fontSize: 11.5, width: 154, overflow: "truncate" },
      },
      visualMap: {
        min: 0,
        max: maxLog,
        dimension: 2,
        orient: "horizontal",
        left: "center",
        bottom: 0,
        itemHeight: 140,
        itemWidth: 10,
        text: ["High (log)", "Low"],
        textStyle: { color: "#697080", fontSize: 11 },
        inRange: {
          color: ["#F3F2EC", "#D4E9E6", "#79BDB4", "#0F766E", "#0B4F4A"],
        },
      },
      series: [
        {
          type: "heatmap",
          data: seriesData,
          label: {
            show: true,
            fontSize: 11,
            formatter: (p: { value?: unknown }) => {
              const arr = p.value as number[];
              return arr && arr[3] > 0 ? formatCompact(arr[3]) : "";
            },
          },
          itemStyle: { borderColor: "#FFFFFF", borderWidth: 2, borderRadius: 3 },
        },
      ],
    };
  }, [data]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-[#16181D]">
          Instructors & Domain Intelligence
        </h1>
        <p className="mt-0.5 text-[13.5px] text-[#525866]">
          Composite rankings from <code className="rounded bg-[#EFEFE9] px-1.5 py-0.5 text-[12px]">sem_instructor_rankings</code> (instructors with 2+ courses) paired with domain-by-difficulty catalog coverage.
        </p>
      </div>

      <section aria-label="Instructor filters" className="panel p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1 flex-1 min-w-[220px]">
            <label htmlFor="inst-search" className="text-[11px] font-medium text-[#525866]">
              Search instructor or domain
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#697080]"
                strokeWidth={1.75}
              />
              <input
                id="inst-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="e.g., Angela Yu, IBM, Data Science..."
                className="h-9 w-full rounded-lg border border-[#D9D7CE] bg-white pl-8 pr-3 text-[13px] text-[#16181D] placeholder:text-[#868C9B] hover:border-[#B8B5A9]"
              />
            </div>
          </div>

          <FilterSelect
            id="inst-platform"
            label="Platform"
            value={platform}
            options={filterOptions?.platforms ?? []}
            onChange={(val) => {
              setPlatform(val);
              setPage(1);
            }}
          />

          <div className="flex flex-col gap-1 min-w-[130px]">
            <label htmlFor="inst-min" className="text-[11px] font-medium text-[#525866]">
              Min courses
            </label>
            <select
              id="inst-min"
              value={minCourses}
              onChange={(e) => {
                setMinCourses(Number(e.target.value));
                setPage(1);
              }}
              className="h-9 rounded-lg border border-[#D9D7CE] bg-white px-2.5 text-[13px] text-[#16181D]"
            >
              <option value={2}>2+ courses</option>
              <option value={5}>5+ courses</option>
              <option value={10}>10+ courses</option>
              <option value={25}>25+ courses</option>
            </select>
          </div>

          <div className="flex flex-col gap-1 min-w-[165px]">
            <label htmlFor="inst-sort" className="text-[11px] font-medium text-[#525866]">
              Sort leaderboard by
            </label>
            <select
              id="inst-sort"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-[#D9D7CE] bg-white px-2.5 text-[13px] text-[#16181D]"
            >
              <option value="composite_score">Composite score</option>
              <option value="total_students">Total enrollments</option>
              <option value="avg_rating">Average rating</option>
              <option value="course_count">Course count</option>
              <option value="avg_value_score">Value score</option>
            </select>
          </div>
        </div>
      </section>

      {error ? <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}

      {loading && !data ? (
        <div className="panel p-5">
          <PanelSkeleton height={340} />
        </div>
      ) : data ? (
        <>
          <MetricStrip
            items={[
              {
                label: "Ranked Instructors",
                value: formatInt(data.summary.total_ranked_instructors),
                detail: `Matching ≥${minCourses} courses`,
              },
              {
                label: "Multi-Platform Authors",
                value: formatInt(data.summary.multi_platform_instructors),
                detail: "Publishing across 2+ learning platforms",
              },
              {
                label: "Top-Decile Score Cutoff",
                value: data.summary.top_decile_cutoff !== null ? data.summary.top_decile_cutoff.toFixed(2) : "N/A",
                detail: "Decile 1 composite score threshold",
              },
              {
                label: "Total Learner Reach",
                value: formatCompact(data.summary.total_students_covered),
                detail: "Combined enrollments across ranked instructors",
              },
            ]}
          />

          <Panel
            title="Domain × Difficulty Catalog Density (Specialized Domains)"
            subtitle="Log-scaled offering volume across the top 10 specialized knowledge domains (excluding Other) and difficulty tiers."
          >
            <EChart
              option={heatmapOption}
              height={340}
              ariaLabel="Heatmap showing course counts across knowledge domains and difficulty levels"
            />
          </Panel>

          <Panel
            title="Instructor Performance Leaderboard"
            subtitle="Composite score = 0.4 × avg rating + 0.3 × ln(enrollments + 1) + 0.3 × review engagement %."
            action={
              <div className="tabular text-[12.5px] text-[#525866]">
                Page {data.page} of {formatInt(totalPages)} ({formatInt(data.total)} instructors)
              </div>
            }
          >
            {data.items.length === 0 ? (
              <EmptyState
                title="No ranked instructors match your search"
                message="Try clearing the search query or lowering the minimum course threshold."
                onReset={() => {
                  setSearchInput("");
                  setSearch("");
                  setPlatform("All");
                  setMinCourses(2);
                  setPage(1);
                }}
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#E7E5DD] text-[11.5px] font-medium text-[#525866]">
                        <th className="pb-2.5 pr-2">Rank</th>
                        <th className="pb-2.5 px-2">Instructor</th>
                        <th className="pb-2.5 px-2">Platforms</th>
                        <th className="pb-2.5 px-2">Primary Domains</th>
                        <th className="pb-2.5 px-2 text-right">Courses</th>
                        <th className="pb-2.5 px-2 text-right">Students</th>
                        <th className="pb-2.5 px-2 text-right">Avg Rating</th>
                        <th className="pb-2.5 px-2 text-right">Engagement</th>
                        <th className="pb-2.5 pl-2 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EFE9] tabular">
                      {data.items.map((row) => (
                        <tr key={row.instructor} className="hover:bg-[#FAFAF7]">
                          <td className="py-2.5 pr-2 text-[#697080]">#{formatInt(row.overall_rank)}</td>
                          <td className="py-2.5 px-2 max-w-[230px]">
                            <div className="truncate font-medium text-[#16181D]" title={row.instructor}>
                              {row.instructor}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap text-[#2C303A]">
                            {row.platforms}
                            {row.platforms_count > 1 ? (
                              <span className="ml-1.5 rounded bg-[#E9EFFD] px-1.5 py-0.5 text-[10.5px] font-medium text-[#1D4ED8]">
                                Multi
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-2 max-w-[220px] truncate text-[#697080]" title={row.domains}>
                            {row.domains}
                          </td>
                          <td className="py-2.5 px-2 text-right text-[#2C303A]">
                            {formatInt(row.course_count)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-medium text-[#16181D]">
                            {formatCompact(row.total_students)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-[#2C303A]">
                            {formatRating(row.avg_rating)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-[#525866]">
                            {row.avg_engagement_pct !== null ? `${row.avg_engagement_pct.toFixed(1)}%` : "N/A"}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-semibold text-[#0F766E]">
                            {row.composite_score.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#ECEAE2] pt-3">
                  <div className="text-[12px] text-[#697080]">
                    Sorted by <span className="font-medium text-[#16181D]">{sortBy.replace("_", " ")}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#D4D2C8] bg-white px-2.5 text-[12px] font-medium text-[#16181D] disabled:opacity-40 hover:bg-[#F7F6F2]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#D4D2C8] bg-white px-2.5 text-[12px] font-medium text-[#16181D] disabled:opacity-40 hover:bg-[#F7F6F2]"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </Panel>
        </>
      ) : null}
    </div>
  );
}
