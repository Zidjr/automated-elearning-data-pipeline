import { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Layers,
  Menu,
  Scale,
  Users,
  X,
} from "lucide-react";
import { apiFetch, formatInt } from "./api";
import type { FilterOptions, HealthData, TabId } from "./types";
import { OverviewView } from "./views/OverviewView";
import { PricingQualityView } from "./views/PricingQualityView";
import { InstructorsView } from "./views/InstructorsView";
import { CourseExplorerView } from "./views/CourseExplorerView";

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  description: string;
  icon: typeof BarChart3;
}> = [
  {
    id: "overview",
    label: "Overview",
    description: "Catalog & platform KPIs",
    icon: BarChart3,
  },
  {
    id: "pricing",
    label: "Pricing & Quality",
    description: "EGP tiers & value scatter",
    icon: Scale,
  },
  {
    id: "instructors",
    label: "Instructors & Domains",
    description: "Rankings & level matrix",
    icon: Users,
  },
  {
    id: "explorer",
    label: "Course Explorer",
    description: "Search & SCD2 lineage",
    icon: BookOpen,
  },
];

function readInitialTab(): TabId {
  const hash = window.location.hash.replace("#", "").trim().toLowerCase();
  if (hash === "pricing" || hash === "instructors" || hash === "explorer") {
    return hash;
  }
  return "overview";
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>(readInitialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [filters, setFilters] = useState<FilterOptions | null>(null);
  const [connectionError, setConnectionError] = useState(false);
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);

  useEffect(() => {
    const onHash = () => setActiveTab(readInitialTab());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setConnectionError(false);
    Promise.all([
      apiFetch<HealthData>("/api/health", undefined, controller.signal),
      apiFetch<FilterOptions>("/api/filters", undefined, controller.signal),
    ])
      .then(([h, f]) => {
        setHealth(h);
        setFilters(f);
        setConnectionError(false);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setConnectionError(true);
      });
    return () => controller.abort();
  }, [bootstrapAttempt]);

  const selectTab = (tab: TabId) => {
    setActiveTab(tab);
    window.history.replaceState(null, "", `#${tab}`);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-center gap-2.5 border-b border-[#E2E0D7] px-4 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#16181D] text-white">
            <Layers className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div>
            <div className="text-[14px] font-semibold tracking-[-0.015em] text-[#16181D]">
              Course Intelligence
            </div>
            <div className="text-[11.5px] text-[#697080]">DEPI E-Learning Warehouse</div>
          </div>
        </div>

        <nav aria-label="Dashboard sections" className="space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => selectTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  active
                    ? "bg-[#E7EEFC] text-[#1D4ED8]"
                    : "text-[#2C303A] hover:bg-[#E6E5DD]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? "text-[#1D4ED8]" : "text-[#525866]"}`}
                  strokeWidth={1.75}
                />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium leading-tight">{item.label}</span>
                  <span
                    className={`block text-[11px] leading-tight mt-0.5 ${
                      active ? "text-[#365FCC]" : "text-[#697080]"
                    }`}
                  >
                    {item.description}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-[#E2E0D7] p-4 text-[12px]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium text-[#16181D]">
            <span
              className={`h-2 w-2 rounded-full ${
                health ? "bg-[#0F766E]" : connectionError ? "bg-[#B91C1C]" : "bg-[#B45309]"
              }`}
              aria-hidden="true"
            />
            {health ? "DuckDB Connected" : connectionError ? "API Unavailable" : "Connecting..."}
          </div>
          {connectionError ? (
            <button
              type="button"
              onClick={() => setBootstrapAttempt((n) => n + 1)}
              className="rounded border border-[#D4D2C8] bg-white px-2 py-0.5 text-[11px] font-medium text-[#16181D] hover:bg-[#F7F6F2]"
            >
              Retry
            </button>
          ) : null}
        </div>
        {health ? (
          <dl className="tabular mt-2.5 space-y-1 text-[11.5px] text-[#525866]">
            <div className="flex justify-between">
              <dt>Offerings</dt>
              <dd className="font-medium text-[#16181D]">{formatInt(health.total_offerings)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>SCD2 Snapshots</dt>
              <dd className="font-medium text-[#16181D]">{formatInt(health.snapshot_rows)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Ranked Authors</dt>
              <dd className="font-medium text-[#16181D]">{formatInt(health.instructors_ranked)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Currency</dt>
              <dd className="font-medium text-[#16181D]">{health.currency}</dd>
            </div>
          </dl>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#16181D] lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[248px] lg:shrink-0 lg:border-r lg:border-[#E2E0D7] lg:bg-[#EFEFE9]">
        {sidebarContent}
      </aside>

      {/* Mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E2E0D7] bg-[#EFEFE9] px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#16181D] text-white">
            <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
          </div>
          <span className="text-[14px] font-semibold text-[#16181D]">Course Intelligence</span>
        </div>
        <button
          type="button"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileMenuOpen((o) => !o)}
          className="rounded-lg border border-[#D4D2C8] bg-white p-1.5 text-[#16181D]"
        >
          {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </header>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="w-[260px] border-r border-[#E2E0D7] bg-[#EFEFE9]">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            className="flex-1 bg-black/25"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      ) : null}

      {/* Main workspace */}
      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        <div className="mx-auto max-w-[1320px]">
          {activeTab === "overview" ? (
            <OverviewView
              filterOptions={filters}
              totalWarehouseCourses={health?.total_offerings ?? null}
            />
          ) : activeTab === "pricing" ? (
            <PricingQualityView filterOptions={filters} />
          ) : activeTab === "instructors" ? (
            <InstructorsView filterOptions={filters} />
          ) : (
            <CourseExplorerView filterOptions={filters} />
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
