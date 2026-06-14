export type TabId = "overview" | "pricing" | "instructors" | "explorer";

export interface HealthData {
  status: string;
  currency: string;
  warehouse_name: string;
  total_offerings: number;
  total_enrolled: number;
  snapshot_rows: number;
  active_offerings: number;
  historical_versions: number;
  last_snapshot_at: string | null;
  platforms_count: number;
  domains_count: number;
  instructors_ranked: number;
}

export interface FilterOptions {
  platforms: string[];
  domains: string[];
  levels: string[];
  languages: string[];
  price_categories: string[];
  offering_types: string[];
}

export interface OverviewFilters {
  platform: string;
  domain: string;
  level: string;
  language: string;
  price_category: string;
}

export interface OverviewData {
  kpis: {
    currency: string;
    total_courses: number;
    total_enrolled: number;
    weighted_avg_rating: number | null;
    avg_rating: number | null;
    median_price_egp: number | null;
    median_cost_per_hour_egp: number | null;
    free_courses: number;
    pct_high_rated: number;
    avg_duration_hours: number | null;
  };
  platforms: Array<{
    platform: string;
    total_courses: number;
    total_enrolled: number;
    avg_rating: number | null;
    median_rating: number | null;
    avg_price_egp: number | null;
    median_price_egp: number | null;
    avg_duration_hours: number | null;
    avg_cost_per_hour_egp: number | null;
    avg_value_score: number | null;
    free_courses: number;
    pct_high_rated: number | null;
  }>;
  domains: Array<{
    domain_name: string;
    total_courses: number;
    platforms_offering: number;
    total_enrolled: number;
    avg_rating: number | null;
    avg_price_egp: number | null;
    avg_duration_hours: number | null;
    avg_value_score: number | null;
    pct_rated_4_plus: number | null;
  }>;
  offering_types: Array<{
    offering_type: string;
    total_courses: number;
    total_enrolled: number;
    avg_rating: number | null;
    avg_price_egp: number | null;
  }>;
  rating_distribution: Array<{
    bucket: string;
    count: number;
  }>;
}

export interface PricingQualityData {
  currency: string;
  pricing_tiers: Array<{
    price_category: string;
    course_count: number;
    pct_of_total: number;
    avg_rating: number | null;
    avg_price_egp: number | null;
    min_price_egp: number | null;
    max_price_egp: number | null;
    total_enrolled: number;
    avg_enrolled: number | null;
    avg_duration_hours: number | null;
    avg_cost_per_hour_egp: number | null;
    avg_value_score: number | null;
    avg_engagement_pct: number | null;
    subscription_count: number;
    one_time_count: number;
  }>;
  quality_by_platform: Array<{
    platform: string;
    quality_tier: string;
    course_count: number;
    pct_of_platform: number;
    avg_rating: number | null;
    avg_price_egp: number | null;
    total_enrolled: number;
    avg_value_score: number | null;
    avg_duration_hours: number | null;
  }>;
  value_scatter: Array<{
    title: string;
    platform: string;
    domain_name: string;
    price_egp: number;
    rating: number;
    enrolled_students: number;
    duration_hours: number | null;
    value_score: number | null;
    cost_per_hour_egp: number | null;
  }>;
}

export interface InstructorsData {
  currency: string;
  total: number;
  page: number;
  page_size: number;
  summary: {
    total_ranked_instructors: number;
    multi_platform_instructors: number;
    top_decile_cutoff: number | null;
    total_students_covered: number;
  };
  items: Array<{
    overall_rank: number;
    decile: number;
    instructor: string;
    course_count: number;
    platforms_count: number;
    platforms: string;
    domains: string;
    avg_rating: number | null;
    total_students: number | null;
    avg_students_per_course: number | null;
    total_reviews: number | null;
    avg_engagement_pct: number | null;
    avg_value_score: number | null;
    avg_weighted_rating: number | null;
    composite_score: number;
  }>;
  domain_level_matrix: Array<{
    domain_name: string;
    level: string;
    course_count: number;
    total_enrolled: number;
    avg_rating: number | null;
    avg_price_egp: number | null;
  }>;
}

export interface CourseItem {
  offering_id: string;
  title: string;
  course_url: string | null;
  skills: string | null;
  platform: string;
  domain_name: string;
  level: string;
  language: string;
  instructor: string;
  offering_type: string;
  last_updated: string | null;
  price_egp: number | null;
  price_category: string;
  rating: number | null;
  review_count: number | null;
  enrolled_students: number | null;
  duration_hours: number | null;
  cost_per_hour_egp: number | null;
  weighted_rating: number | null;
  value_score: number | null;
}

export interface CoursesData {
  currency: string;
  total: number;
  page: number;
  page_size: number;
  items: CourseItem[];
  best_value: CourseItem[];
}

export interface WarehouseLineageData {
  warehouse_name: string;
  tables: Array<{
    schema: string;
    table: string;
    type: string;
    layer: string;
    row_count: number;
  }>;
  scd2: {
    total_snapshot_rows: number;
    current_offerings: number;
    historical_versions: number;
    distinct_tracked_offerings: number;
    latest_valid_from: string | null;
  };
  dbt_tests_configured: number;
}
