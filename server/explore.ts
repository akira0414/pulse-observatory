import { performance } from "node:perf_hooks";
import { conditions, encodeCursor, filterSchema } from "./filters.ts";
import type { PageFilters, Filters } from "./filters.ts";
import type {
  Database,
  Log,
  Dashboard,
  Summary,
  Trend,
  Service,
} from "./types.ts";
import { createSearch } from "./elastic.ts";
export function createExplorer(db: Database, elasticUrl?: string) {
  const search = createSearch(elasticUrl);
  const cache = new Map<string, { until: number; data: Dashboard }>();
  return {
    search,
    clear() {
      cache.clear();
    },
    get cacheEntries() {
      return cache.size;
    },
    async explore(f: PageFilters) {
      const started = performance.now();
      if (await search.ready()) {
        try {
          return {
            ...(await search.explore(f)),
            engine: "Elasticsearch",
            searchMode: "literal substring",
            generatedAt: new Date().toISOString(),
            durationMs: +(performance.now() - started).toFixed(2),
          };
        } catch {
          /* Recompute BOTH hits and aggregates using SQL. */
        }
      }
      const rows = await db.query<Log>(
        `SELECT * FROM logs WHERE ${conditions(f, f.cursor).sql} ORDER BY created_at DESC,id DESC LIMIT $${conditions(f, f.cursor).args.length + 1}`,
        [...conditions(f, f.cursor).args, f.limit + 1],
      );
      const items = rows.slice(0, f.limit);
      let dashboard: Dashboard | undefined;
      if (f.includeSummary === "true") {
        const key = JSON.stringify({ engine: "SQL", ...filterSchema.parse(f) });
        const hit = cache.get(key);
        if (hit && hit.until > Date.now())
          dashboard = { ...hit.data, cached: true };
        else {
          const { sql, args } = conditions(f);
          dashboard = await db.transaction(async (tx) => {
            const [s] = await tx.query<Summary>(
              `SELECT COUNT(*) AS total,COALESCE(AVG(latency),0) AS avg_latency,COALESCE(SUM(CASE WHEN level='error' THEN 1 ELSE 0 END),0) AS errors,COUNT(DISTINCT service) AS services FROM logs WHERE ${sql}`,
              args,
            );
            const trend = await tx.query<Trend>(
              `SELECT SUBSTR(created_at,1,10) AS day,COUNT(*) AS total,SUM(CASE WHEN level='error' THEN 1 ELSE 0 END) AS errors,AVG(latency) AS latency FROM logs WHERE ${sql} GROUP BY SUBSTR(created_at,1,10) ORDER BY day`,
              args,
            );
            const services = await tx.query<Service>(
              `SELECT service,COUNT(*) AS total,AVG(latency) AS latency,SUM(CASE WHEN level='error' THEN 1 ELSE 0 END) AS errors FROM logs WHERE ${sql} GROUP BY service ORDER BY total DESC LIMIT 20`,
              args,
            );
            const summary = {
              total: Number(s.total),
              avg_latency: Number(s.avg_latency),
              errors: Number(s.errors),
              services: Number(s.services),
            };
            return {
              summary,
              trend: trend.map((p) => ({
                ...p,
                total: Number(p.total),
                errors: Number(p.errors),
                latency: Number(p.latency),
              })),
              services: services.map((p) => ({
                ...p,
                total: Number(p.total),
                errors: Number(p.errors),
                latency: Number(p.latency),
              })),
              cached: false,
            };
          });
          if (cache.size >= 100) cache.delete(cache.keys().next().value!);
          cache.set(key, { until: Date.now() + 15000, data: dashboard });
        }
      }
      return {
        items,
        nextCursor: rows.length > f.limit ? encodeCursor(items.at(-1)!) : null,
        ...dashboard,
        engine: elasticUrl ? "SQL fallback" : "SQL",
        searchMode: "literal substring",
        generatedAt: new Date().toISOString(),
        durationMs: +(performance.now() - started).toFixed(2),
      };
    },
    async *batches(f: Filters, size = 1000): AsyncGenerator<Log[]> {
      let cursor: string | undefined;
      while (true) {
        const { sql, args } = conditions(f, cursor);
        const rows = await db.query<Log>(
          `SELECT * FROM logs WHERE ${sql} ORDER BY created_at DESC,id DESC LIMIT $${args.length + 1}`,
          [...args, size],
        );
        if (!rows.length) break;
        yield rows;
        cursor = encodeCursor(rows.at(-1)!);
      }
    },
  };
}
