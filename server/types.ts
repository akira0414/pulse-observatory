export type Role = "admin" | "viewer";
export type User = { id: string; email: string; name: string; role: Role };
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
export type Summary = {
  total: number;
  avg_latency: number;
  errors: number;
  services: number;
};
export type Trend = {
  day: string;
  total: number;
  errors: number;
  latency: number;
};
export type Service = {
  service: string;
  total: number;
  latency: number;
  errors: number;
};
export type Dashboard = {
  summary: Summary;
  trend: Trend[];
  services: Service[];
  cached: boolean;
};
export type Job = {
  id: string;
  owner_id: string;
  type: "export" | "reindex";
  status: "queued" | "running" | "completed" | "failed";
  filters: string;
  result: string | null;
  error: string | null;
  progress: number;
  processed: number;
  attempts: number;
  next_attempt: number;
  lease_until: number;
  lease_token: string | null;
  created_at: string;
  updated_at: string;
};
export type Value = string | number | null;
export interface Database {
  kind: string;
  dialect: "postgres" | "sqlite";
  query<T extends object = Record<string, unknown>>(
    sql: string,
    params?: Value[],
  ): Promise<T[]>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (db: Database) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
