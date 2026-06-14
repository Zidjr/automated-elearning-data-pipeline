import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Database,
  ExternalLink,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  apiFetch,
  formatCompact,
  formatEgp,
  formatHours,
  formatInt,
  formatRating,
  safeHttpUrl,
} from "../api";
import {
  EmptyState,
  ErrorBanner,
  FilterSelect,
  Panel,
  PanelSkeleton,
  PlatformDot,
} from "../components/UiPrimitives";
import type { CoursesData, FilterOptions, WarehouseLineageData } from "../types";

export function CourseExplorerView({ filterOptions }: { filterOptions: FilterOptions | null }) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("All");
  const [domain, setDomain] = useState("All");
  const [level, setLevel] = useState("All");
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [minRating, setMinRating] = useState<string>("4.0");
  const [sortBy, setSortBy] = useState("weighted_rating");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<CoursesData | null>(null);
  const [lineage, setLineage] = useState<WarehouseLineageData | null>(null);
  const [showLineage, setShowLineage] = useState(true);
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
    apiFetch<WarehouseLineageData>("/api/warehouse-lineage", undefined, controller.signal)
      .then(setLineage)
      .catch(() => {
        // non-blocking metadata panel
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    apiFetch<CoursesData>(
      "/api/courses",
      {
        search,
        platform,
        domain,
        level,
        max_price: maxPrice.trim() ? Number(maxPrice) : undefined,
        min_rating: minRating ? Number(minRating) : undefined,
        sort_by: sortBy,
        page,
        page_size: 12,
      },
      controller.signal,
    )
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to search course catalog.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [search, platform, domain, level, maxPrice, minRating, sortBy, page, reloadKey]);

  const resetFilters = () => {
    setSearchInput("");
    setSearch("");
    setPlatform("All");
    setDomain("All");
    setLevel("All");
    setMaxPrice("");
    setMinRating("");
    setSortBy("weighted_rating");
    setPage(1);
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-[#16181D]">
            Course Catalog & Warehouse Lineage
          </h1>
          <p className="mt-0.5 text-[13.5px] text-[#525866]">
            Faceted search across all Star Schema offerings with best-value recommendations and live DuckDB SCD Type 2 status.
          </p>
        </div>
        {data ? (
          <div className="tabular text-[12.5px] text-[#525866]">
            <span className="font-semibold text-[#16181D]">{formatInt(data.total)}</span> matching offerings
          </div>
        ) : null}
      </div>

      {/* Search & facets */}
      <section aria-label="Course search filters" className="panel p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-9 items-end">
          <div className="flex flex-col gap-1 sm:col-span-2 xl:col-span-2">
            <label htmlFor="ce-search" className="text-[11px] font-medium text-[#525866]">
              Keyword (title, skill, or instructor)
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#697080]"
                strokeWidth={1.75}
              />
              <input
                id="ce-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Python, SQL, ML, dbt..."
                className="h-9 w-full rounded-lg border border-[#D9D7CE] bg-white pl-8 pr-3 text-[13px] text-[#16181D] placeholder:text-[#868C9B]"
              />
            </div>
          </div>

          <FilterSelect
            id="ce-platform"
            label="Platform"
            value={platform}
            options={filterOptions?.platforms ?? []}
            onChange={(val) => {
              setPlatform(val);
              setPage(1);
            }}
          />
          <FilterSelect
            id="ce-domain"
            label="Domain"
            value={domain}
            options={filterOptions?.domains ?? []}
            onChange={(val) => {
              setDomain(val);
              setPage(1);
            }}
          />
          <FilterSelect
            id="ce-level"
            label="Level"
            value={level}
            options={filterOptions?.levels ?? []}
            onChange={(val) => {
              setLevel(val);
              setPage(1);
            }}
          />

          <div className="flex flex-col gap-1">
            <label htmlFor="ce-max-price" className="text-[11px] font-medium text-[#525866]">
              Max EGP
            </label>
            <input
              id="ce-max-price"
              type="number"
              min={0}
              step={100}
              value={maxPrice}
              onChange={(e) => {
                setMaxPrice(e.target.value);
                setPage(1);
              }}
              placeholder="Any"
              className="tabular h-9 w-full rounded-lg border border-[#D9D7CE] bg-white px-2.5 text-[13px] text-[#16181D]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ce-min-rating" className="text-[11px] font-medium text-[#525866]">
              Min rating
            </label>
            <select
              id="ce-min-rating"
              value={minRating}
              onChange={(e) => {
                setMinRating(e.target.value);
                setPage(1);
              }}
              className="h-9 w-full rounded-lg border border-[#D9D7CE] bg-white px-2 text-[13px] text-[#16181D]"
            >
              <option value="">Any</option>
              <option value="3.5">3.5+</option>
              <option value="4.0">4.0+</option>
              <option value="4.5">4.5+</option>
            </select>
          </div>

          <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-2">
            <div className="flex flex-col gap-1 flex-1 min-w-0">
              <label htmlFor="ce-sort" className="text-[11px] font-medium text-[#525866]">
                Sort by
              </label>
              <select
                id="ce-sort"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-full rounded-lg border border-[#D9D7CE] bg-white px-2.5 text-[13px] text-[#16181D]"
              >
                <option value="weighted_rating">Weighted rating</option>
                <option value="value_score">Value score</option>
                <option value="enrolled_students">Enrollments</option>
                <option value="rating">Raw rating</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
              </select>
            </div>
            <button
              type="button"
              onClick={resetFilters}
              title="Reset filters"
              aria-label="Reset filters"
              className="h-9 shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-[#D4D2C8] bg-[#F7F6F2] px-2.5 text-[12.5px] font-medium text-[#16181D] hover:bg-[#ECEAE2]"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Reset
            </button>
          </div>
        </div>
      </section>

      {error ? <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}

      {loading && !data ? (
        <div className="panel p-5">
          <PanelSkeleton height={300} />
        </div>
      ) : data ? (
        <>
          {/* Best-Value Recommendations */}
          {data.best_value.length > 0 ? (
            <Panel
              title="Best-Value Recommendations"
              subtitle="Top matching courses rated 4.3+ with 1,000+ enrollments ranked by value score."
            >
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
                {data.best_value.map((course) => (
                  <article
                    key={`${course.platform}-${course.offering_id}`}
                    className="flex flex-col justify-between rounded-lg border border-[#E5E3DA] bg-[#FAFAF7] p-3.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <PlatformDot platform={course.platform} />
                        <span className="tabular text-[11.5px] font-semibold text-[#0F766E]">
                          Value {course.value_score?.toFixed(2) ?? "N/A"}
                        </span>
                      </div>
                      <h3 className="mt-2 line-clamp-2 text-[13.5px] font-semibold leading-snug text-[#16181D]">
                        {course.title}
                      </h3>
                      <p className="mt-1 truncate text-[12px] text-[#697080]">
                        {course.domain_name} · {course.level}
                      </p>
                    </div>
                    <div className="tabular mt-3 flex items-center justify-between border-t border-[#ECEAE2] pt-2.5 text-[12px]">
                      <div>
                        <span className="font-semibold text-[#16181D]">{formatEgp(course.price_egp)}</span>
                        <span className="ml-2 text-[#525866]">{formatRating(course.rating)} / 5</span>
                        <span className="ml-2 text-[#697080]">{formatCompact(course.enrolled_students)}</span>
                      </div>
                      {safeHttpUrl(course.course_url) ? (
                        <a
                          href={safeHttpUrl(course.course_url)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${course.title}`}
                          className="text-[#1D4ED8] hover:text-[#1E40AF]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </a>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            </Panel>
          ) : null}

          {/* Catalog Table */}
          <Panel
            title="Unified Course Catalog"
            subtitle="Live Star Schema query joining fact_offerings with dim_offering (is_current = TRUE) and all 7 analytical dimensions."
            action={
              <div className="tabular text-[12.5px] text-[#525866]">
                Page {data.page} of {formatInt(totalPages)}
              </div>
            }
          >
            {data.items.length === 0 ? (
              <EmptyState
                title="No courses match these criteria"
                message="Try removing the max price cap or clearing your search keywords."
                onReset={resetFilters}
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#E7E5DD] text-[11.5px] font-medium text-[#525866]">
                        <th className="pb-2.5 pr-3">Course</th>
                        <th className="pb-2.5 px-2">Platform</th>
                        <th className="pb-2.5 px-2">Domain</th>
                        <th className="pb-2.5 px-2">Level</th>
                        <th className="pb-2.5 px-2 text-right">Price (EGP)</th>
                        <th className="pb-2.5 px-2 text-right">Rating</th>
                        <th className="pb-2.5 px-2 text-right">Students</th>
                        <th className="pb-2.5 px-2 text-right">Duration</th>
                        <th className="pb-2.5 pl-2 text-right">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EFE9] tabular">
                      {data.items.map((c) => (
                        <tr key={`${c.platform}-${c.offering_id}`} className="hover:bg-[#FAFAF7]">
                          <td className="py-2.5 pr-3 max-w-[300px]">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-medium text-[#16181D]" title={c.title}>
                                {c.title}
                              </span>
                              {safeHttpUrl(c.course_url) ? (
                                <a
                                  href={safeHttpUrl(c.course_url)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Open ${c.title}`}
                                  className="shrink-0 text-[#697080] hover:text-[#1D4ED8]"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                                </a>
                              ) : null}
                            </div>
                            <div className="truncate text-[11.5px] text-[#697080]" title={c.instructor}>
                              {c.instructor} · {c.language}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <PlatformDot platform={c.platform} />
                          </td>
                          <td className="py-2.5 px-2 text-[#2C303A] whitespace-nowrap">{c.domain_name}</td>
                          <td className="py-2.5 px-2 text-[#525866] whitespace-nowrap">{c.level}</td>
                          <td className="py-2.5 px-2 text-right font-medium text-[#16181D] whitespace-nowrap">
                            {formatEgp(c.price_egp)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-[#2C303A]">{formatRating(c.rating)}</td>
                          <td className="py-2.5 px-2 text-right text-[#2C303A]">
                            {formatCompact(c.enrolled_students)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-[#525866] whitespace-nowrap">
                            {formatHours(c.duration_hours)}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-medium text-[#0F766E]">
                            {c.value_score !== null ? c.value_score.toFixed(2) : "N/A"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#ECEAE2] pt-3">
                  <div className="tabular text-[12px] text-[#697080]">
                    Showing {(data.page - 1) * data.page_size + 1} to{" "}
                    {Math.min(data.page * data.page_size, data.total)} of {formatInt(data.total)}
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

      {/* Inline Warehouse Lineage & SCD Type 2 Status */}
      {lineage ? (
        <section className="panel p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-[#0F766E]" strokeWidth={1.75} />
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#16181D]">
                  Warehouse Lineage & SCD Type 2 Status
                </h2>
                <p className="text-[12.5px] text-[#697080]">
                  Live DuckDB catalog ({lineage.warehouse_name}) · {lineage.dbt_tests_configured} dbt data quality tests · Snapshot tracking title, description, skills, URL, and EGP price.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowLineage((s) => !s)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D4D2C8] bg-[#F7F6F2] px-2.5 py-1.5 text-[12px] font-medium text-[#16181D] hover:bg-[#ECEAE2]"
            >
              {showLineage ? "Hide tables" : "Show tables"}
              {showLineage ? (
                <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
            </button>
          </div>

          <div className="tabular mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-[#F7F6F2] px-3.5 py-2.5">
              <div className="text-[11.5px] text-[#525866]">Active Offerings (is_current)</div>
              <div className="mt-0.5 text-[17px] font-semibold text-[#16181D]">
                {formatInt(lineage.scd2.current_offerings)}
              </div>
            </div>
            <div className="rounded-lg bg-[#F7F6F2] px-3.5 py-2.5">
              <div className="text-[11.5px] text-[#525866]">Historical SCD2 Versions</div>
              <div className="mt-0.5 text-[17px] font-semibold text-[#16181D]">
                {formatInt(lineage.scd2.historical_versions)}
              </div>
            </div>
            <div className="rounded-lg bg-[#F7F6F2] px-3.5 py-2.5">
              <div className="text-[11.5px] text-[#525866]">DuckDB Objects</div>
              <div className="mt-0.5 text-[17px] font-semibold text-[#16181D]">
                {formatInt(lineage.tables.length)}
              </div>
            </div>
            <div className="rounded-lg bg-[#F7F6F2] px-3.5 py-2.5">
              <div className="text-[11.5px] text-[#525866]">dbt Quality Gates</div>
              <div className="mt-0.5 text-[17px] font-semibold text-[#0F766E]">
                {lineage.dbt_tests_configured} tests
              </div>
            </div>
          </div>

          {showLineage ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[#E7E5DD] text-[11px] font-medium text-[#525866]">
                    <th className="pb-2 pr-3">Layer</th>
                    <th className="pb-2 px-2">Schema.Object</th>
                    <th className="pb-2 px-2">Materialization</th>
                    <th className="pb-2 pl-2 text-right">Row Count</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EFE9] tabular">
                  {lineage.tables.map((t) => (
                    <tr key={`${t.schema}.${t.table}`} className="hover:bg-[#FAFAF7]">
                      <td className="py-1.5 pr-3 text-[#525866]">{t.layer}</td>
                      <td className="py-1.5 px-2 font-mono text-[11.5px] text-[#16181D]">
                        {t.schema}.{t.table}
                      </td>
                      <td className="py-1.5 px-2 text-[#697080]">{t.type}</td>
                      <td className="py-1.5 pl-2 text-right font-medium text-[#16181D]">
                        {formatInt(t.row_count)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
