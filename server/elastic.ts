import { randomBytes } from "node:crypto";
import { parseCursor, encodeCursor } from "./filters.ts";
import type { PageFilters } from "./filters.ts";
import { referenceDate } from "./config.ts";
import type { Log, Dashboard, Trend, Service } from "./types.ts";
type ESQuery = Record<string, unknown>;
type ESBucket = {
  key: string;
  key_as_string: string;
  doc_count: number;
  latency: { value: number };
  errors: { doc_count: number };
};
type ESResponse = {
  hits: { total: { value: number }; hits: { _source: Log }[] };
  aggregations?: {
    total: { value: number };
    latency: { value: number };
    errors: { doc_count: number };
    service_count: { value: number };
    days: { buckets: ESBucket[] };
    services: { buckets: ESBucket[] };
  };
};
const alias = "pulse-current";
export function createSearch(url?: string) {
  let checked = 0,
    available = false;
  async function request<T>(
    path: string,
    options: RequestInit = {},
  ): Promise<T> {
    if (!url) throw new Error("Elasticsearch is not configured");
    const response = await fetch(url + path, {
      ...options,
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json", ...options.headers },
    });
    if (!response.ok)
      throw Object.assign(
        new Error(`Search service returned ${response.status}`),
        { status: response.status },
      );
    return response.json() as Promise<T>;
  }
  function filters(f: PageFilters) {
    const filter: ESQuery[] = [
      {
        range: {
          created_at: {
            gte: new Date(+referenceDate - f.days * 86400000).toISOString(),
            lt: referenceDate.toISOString(),
          },
        },
      },
    ];
    for (const key of ["level", "service", "region", "trace"] as const) {
      if (f[key] && f[key] !== "all")
        filter.push({ term: { [key === "trace" ? "trace_id" : key]: f[key] } });
    }
    if (f.q) {
      const escaped = f.q.replace(/[\\*?]/g, "\\$&");
      filter.push({
        bool: {
          minimum_should_match: 1,
          should: ["service", "message", "trace_id"].map((field) => ({
            wildcard: {
              [field]: { value: `*${escaped}*`, case_insensitive: true },
            },
          })),
        },
      });
    }
    return filter;
  }
  return {
    async ready() {
      if (!url) return false;
      if (Date.now() - checked < 5000) return available;
      checked = Date.now();
      try {
        await request(`/_alias/${alias}`);
        available = true;
      } catch {
        available = false;
      }
      return available;
    },
    async explore(f: PageFilters) {
      const common = filters(f);
      const page = [...common];
      const before = parseCursor(f.cursor);
      if (before)
        page.push({
          bool: {
            minimum_should_match: 1,
            should: [
              { range: { created_at: { lt: before.date } } },
              {
                bool: {
                  filter: [
                    { term: { created_at: before.date } },
                    { range: { id: { lt: before.id } } },
                  ],
                },
              },
            ],
          },
        });
      const aggregates = {
        total: { value_count: { field: "id" } },
        latency: { avg: { field: "latency" } },
        errors: { filter: { term: { level: "error" } } },
        service_count: {
          cardinality: { field: "service", precision_threshold: 40000 },
        },
        days: {
          date_histogram: {
            field: "created_at",
            calendar_interval: "day",
            format: "yyyy-MM-dd",
            min_doc_count: 1,
          },
          aggs: {
            latency: { avg: { field: "latency" } },
            errors: { filter: { term: { level: "error" } } },
          },
        },
        services: {
          terms: { field: "service", size: 20 },
          aggs: {
            latency: { avg: { field: "latency" } },
            errors: { filter: { term: { level: "error" } } },
          },
        },
      };
      // post_filter restricts pagination only; aggregates retain the complete filter set.
      const r = await request<ESResponse>(`/${alias}/_search`, {
        method: "POST",
        body: JSON.stringify({
          size: f.limit + 1,
          track_total_hits: true,
          sort: [{ created_at: "desc" }, { id: "desc" }],
          query: { bool: { filter: common } },
          post_filter: { bool: { filter: page } },
          ...(f.includeSummary === "true" ? { aggs: aggregates } : {}),
        }),
      });
      const items = r.hits.hits.slice(0, f.limit).map((h) => h._source);
      let dashboard: Dashboard | undefined;
      if (r.aggregations) {
        const a = r.aggregations;
        dashboard = {
          summary: {
            total: a.total.value,
            avg_latency: a.latency.value || 0,
            errors: a.errors.doc_count,
            services: a.service_count.value,
          },
          trend: a.days.buckets.map((b): Trend => ({
            day: b.key_as_string,
            total: b.doc_count,
            errors: b.errors.doc_count,
            latency: b.latency.value || 0,
          })),
          services: a.services.buckets.map((b): Service => ({
            service: b.key,
            total: b.doc_count,
            errors: b.errors.doc_count,
            latency: b.latency.value || 0,
          })),
          cached: false,
        };
      }
      return {
        items,
        nextCursor:
          r.hits.hits.length > f.limit ? encodeCursor(items.at(-1)!) : null,
        ...dashboard,
      };
    },
    async index(
      batches: AsyncIterable<Log[]>,
      progress: (n: number) => Promise<void>,
    ) {
      const name = `pulse-logs-${Date.now()}-${randomBytes(4).toString("hex")}`;
      let count = 0;
      await request(`/${name}`, {
        method: "PUT",
        body: JSON.stringify({
          mappings: {
            properties: {
              id: { type: "integer" },
              service: { type: "keyword" },
              message: { type: "wildcard" },
              trace_id: { type: "keyword" },
              level: { type: "keyword" },
              region: { type: "keyword" },
              latency: { type: "integer" },
              created_at: { type: "date" },
            },
          },
        }),
      });
      try {
        for await (const batch of batches) {
          const body =
            batch
              .flatMap((row) => [
                JSON.stringify({ index: { _index: name, _id: row.id } }),
                JSON.stringify(row),
              ])
              .join("\n") + "\n";
          const result = await request<{ errors: boolean }>("/_bulk", {
            method: "POST",
            headers: { "Content-Type": "application/x-ndjson" },
            body,
          });
          if (result.errors) throw new Error("Search bulk indexing failed");
          count += batch.length;
          await progress(count);
        }
        await request(`/${name}/_refresh`, { method: "POST" });
        await request("/_aliases", {
          method: "POST",
          body: JSON.stringify({
            actions: [
              { remove: { index: "pulse-logs-*", alias, must_exist: false } },
              { add: { index: name, alias } },
            ],
          }),
        });
        checked = 0;
        available = true;
        return count;
      } catch (error) {
        await request(`/${name}`, { method: "DELETE" }).catch(() => {});
        throw error;
      }
    },
  };
}
