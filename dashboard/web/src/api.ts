import type { CoursesData, InstructorsData } from "./types";

export const PLATFORM_COLORS: Record<string, string> = {
  Udemy: "#0F766E",
  Coursera: "#1D4ED8",
  Udacity: "#B45309",
};

export const QUALITY_COLORS: Record<string, string> = {
  Premium: "#0F766E",
  High: "#2563EB",
  Medium: "#64748B",
  Low: "#D97706",
  Unrated: "#CBD5E1",
};

const staticCache = new Map<string, Promise<unknown>>();

function isStaticDemoMode(): boolean {
  const meta = import.meta as unknown as { env?: Record<string, string> };
  return meta?.env?.VITE_STATIC_DEMO === "true";
}

function loadStaticJson<T>(file: string): Promise<T> {
  const key = `./demo-data/${file}`;
  let pending = staticCache.get(key);
  if (!pending) {
    pending = fetch(key).then((resp) => {
      if (!resp.ok) throw new Error(`Static demo asset missing: ${file}`);
      return resp.json();
    });
    staticCache.set(key, pending);
  }
  return pending as Promise<T>;
}

async function staticApiFetch<T>(
  path: string,
  params?: Record<string, string | number | undefined | null>,
): Promise<T> {
  const clean = (v: string | number | undefined | null): string => {
    if (v === undefined || v === null || v === "" || v === "All") return "";
    return String(v);
  };

  if (path === "/api/health") return loadStaticJson<T>("health.json");
  if (path === "/api/filters") return loadStaticJson<T>("filters.json");
  if (path === "/api/warehouse-lineage") return loadStaticJson<T>("lineage.json");

  if (path === "/api/overview") {
    const plat = clean(params?.platform) || "All";
    const file = ["All", "Udemy", "Coursera", "Udacity"].includes(plat)
      ? `overview_${plat}.json`
      : "overview_All.json";
    return loadStaticJson<T>(file);
  }

  if (path === "/api/pricing-quality") {
    const plat = clean(params?.platform) || "All";
    const file = ["All", "Udemy", "Coursera", "Udacity"].includes(plat)
      ? `pricing_${plat}.json`
      : "pricing_All.json";
    return loadStaticJson<T>(file);
  }

  if (path === "/api/instructors") {
    const base = await loadStaticJson<InstructorsData>("instructors.json");
    const search = clean(params?.search).toLowerCase();
    const plat = clean(params?.platform);
    const minCourses = Number(params?.min_courses ?? 2);
    const sortBy = clean(params?.sort_by) || "composite_score";
    const page = Math.max(1, Number(params?.page ?? 1));
    const pageSize = Math.max(5, Number(params?.page_size ?? 20));

    let items = base.items.filter((row) => {
      if (row.course_count < minCourses) return false;
      if (plat && !row.platforms.includes(plat)) return false;
      if (search && !row.instructor.toLowerCase().includes(search)) return false;
      return true;
    });

    items = [...items].sort((a, b) => {
      const av = (a as unknown as Record<string, number | null>)[sortBy] ?? -1;
      const bv = (b as unknown as Record<string, number | null>)[sortBy] ?? -1;
      return bv - av;
    });

    const start = (page - 1) * pageSize;
    return {
      ...base,
      total: items.length,
      page,
      page_size: pageSize,
      items: items.slice(start, start + pageSize),
    } as T;
  }

  if (path === "/api/courses") {
    const base = await loadStaticJson<CoursesData>("courses.json");
    const search = clean(params?.search).toLowerCase();
    const plat = clean(params?.platform);
    const domain = clean(params?.domain);
    const level = clean(params?.level);
    const language = clean(params?.language);
    const maxPrice = params?.max_price !== undefined && params?.max_price !== null && params?.max_price !== ""
      ? Number(params.max_price)
      : null;
    const minRating = params?.min_rating !== undefined && params?.min_rating !== null && params?.min_rating !== ""
      ? Number(params.min_rating)
      : null;
    const maxHours = params?.max_hours !== undefined && params?.max_hours !== null && params?.max_hours !== ""
      ? Number(params.max_hours)
      : null;
    const sortBy = clean(params?.sort_by) || "value_score";
    const page = Math.max(1, Number(params?.page ?? 1));
    const pageSize = Math.max(5, Number(params?.page_size ?? 25));

    let items = base.items.filter((c) => {
      if (plat && c.platform !== plat) return false;
      if (domain && c.domain_name !== domain) return false;
      if (level && c.level !== level) return false;
      if (language && c.language !== language) return false;
      if (maxPrice !== null && (c.price_egp === null || c.price_egp > maxPrice)) return false;
      if (minRating !== null && (c.rating === null || c.rating < minRating)) return false;
      if (maxHours !== null && (c.duration_hours === null || c.duration_hours > maxHours)) return false;
      if (search) {
        const hay = `${c.title} ${c.instructor} ${c.skills ?? ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    items = [...items].sort((a, b) => {
      if (sortBy === "price_asc") return (a.price_egp ?? 1e12) - (b.price_egp ?? 1e12);
      if (sortBy === "price_desc") return (b.price_egp ?? -1) - (a.price_egp ?? -1);
      const av = (a as unknown as Record<string, number | null>)[sortBy] ?? -1;
      const bv = (b as unknown as Record<string, number | null>)[sortBy] ?? -1;
      return bv - av;
    });

    const start = (page - 1) * pageSize;
    return {
      ...base,
      total: items.length,
      page,
      page_size: pageSize,
      items: items.slice(start, start + pageSize),
    } as T;
  }

  throw new Error(`Unsupported static demo endpoint: ${path}`);
}

export async function apiFetch<T>(
  path: string,
  params?: Record<string, string | number | undefined | null>,
  signal?: AbortSignal,
): Promise<T> {
  if (isStaticDemoMode()) {
    return staticApiFetch<T>(path, params);
  }
  const qs = new URLSearchParams();
  if (params) {
    for (const [key, val] of Object.entries(params)) {
      if (val !== undefined && val !== null && val !== "" && val !== "All") {
        qs.set(key, String(val));
      }
    }
  }
  const url = qs.toString() ? `${path}?${qs.toString()}` : path;
  const resp = await fetch(url, { signal });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const errJson = (await resp.json()) as { detail?: string };
      if (errJson.detail) detail = errJson.detail;
    } catch {
      // keep status text
    }
    throw new Error(detail);
  }
  return (await resp.json()) as T;
}

export function formatInt(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "N/A";
  return Math.round(val).toLocaleString("en-US");
}

export function formatCompact(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "N/A";
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return Math.round(val).toLocaleString("en-US");
}

export function formatEgp(val: number | null | undefined, decimals = 0): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "N/A";
  if (val === 0) return "Free";
  return `EGP ${val.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatRating(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "N/A";
  return val.toFixed(2);
}

export function formatHours(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "N/A";
  return `${val.toFixed(1)} hrs`;
}

export function titleCaseOffering(raw: string): string {
  return raw
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ""))
    .join(" ");
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}
