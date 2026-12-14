export type Log = {
  id: number;
  service: string;
  trace_id: string;
  message: string;
  region: string;
  latency: number;
  level: "info" | "warn" | "error";
  created_at: string;
};
export type Dashboard = {
  summary: {
    total: number;
    avg_latency: number;
    errors: number;
    services: number;
  };
  trend: { day: string; total: number; errors: number; latency: number }[];
  services: {
    service: string;
    total: number;
    latency: number;
    errors: number;
  }[];
  cached: boolean;
};
export type LogPage = {
  items: Log[];
  nextCursor: string | null;
  engine: string;
  durationMs: number;
};
export type Job = {
  id: string;
  type: string;
  status: string;
  error?: string;
  created_at: string;
  progress: number;
  processed: number;
  attempts: number;
};
export type System = {
  database: string;
  search: string;
  requests: number;
  errors: number;
  cacheEntries: number;
  uptimeSeconds: number;
  queue: string;
  dataset: string;
  referenceDate: string;
};
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch("/api" + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401)
      window.dispatchEvent(new Event("pulse:session-expired"));
    throw new Error(
      (data.error || "請求失敗") +
        (data.requestId ? `（追蹤編號 ${data.requestId}）` : ""),
    );
  }
  return data;
}
export type User = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "viewer";
};
export type Explore = LogPage &
  Partial<Dashboard> & { generatedAt: string; requestId: string };
export type Filters = {
  q: string;
  level: string;
  days: string;
  service: string;
  region: string;
  trace: string;
};
export type SavedSearch = { id: string; name: string; filters: Filters };
