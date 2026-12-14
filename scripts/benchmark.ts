import { performance } from "node:perf_hooks";
import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { openDatabase } from "../server/db.ts";
import { seedLogs } from "../server/seed.ts";
import { createExplorer } from "../server/explore.ts";
import { pageSchema } from "../server/filters.ts";
import { root } from "../server/config.ts";
import { cpus, platform, totalmem } from "node:os";
// Dedicated SQLite database by default. PostgreSQL is opt-in and must be disposable.
const count = Number(process.env.BENCH_COUNT) || 100000;
if (![10000, 100000, 1000000].includes(count))
  throw new Error("BENCH_COUNT must be 10000, 100000 or 1000000");
const directory = resolve(root, "work/benchmark");
await mkdir(directory, { recursive: true });
const db = await openDatabase(
  process.env.BENCH_DATABASE_URL || "",
  resolve(directory, `benchmark-${count}.db`),
);
try {
  await seedLogs(db, count);
  const explorer = createExplorer(db);
  const input = pageSchema.parse({ level: "error", q: "timeout" });
  const run = async (cold: boolean) => {
    const durations: number[] = [];
    const started = performance.now();
    for (let n = 0; n < 30; n++) {
      if (cold) explorer.clear();
      const t = performance.now();
      await explorer.explore(input);
      durations.push(performance.now() - t);
    }
    durations.sort((a, b) => a - b);
    return {
      iterations: 30,
      concurrency: 1,
      p50: durations[14],
      p95: durations[28],
      p99: durations[29],
      queriesPerSecond: (30 / (performance.now() - started)) * 1000,
    };
  };
  const filters = await import("../server/filters.ts");
  const where = filters.conditions(input);
  const plans =
    db.dialect === "postgres"
      ? await db.query(
          `EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT * FROM logs WHERE ${where.sql} ORDER BY created_at DESC,id DESC LIMIT 26`,
          where.args,
        )
      : await db.query(
          `EXPLAIN QUERY PLAN SELECT * FROM logs WHERE ${where.sql} ORDER BY created_at DESC,id DESC LIMIT 26`,
          where.args,
        );
  const report = {
    generatedAt: new Date().toISOString(),
    runtime: process.version,
    database: db.kind,
    rows: count,
    hardware: {
      platform: platform(),
      cpu: cpus()[0]?.model,
      memoryGB: +(totalmem() / 1024 ** 3).toFixed(1),
    },
    note: "In-process query benchmark, not HTTP RPS or browser rendering. Cold means app cache cleared; OS/DB cache is not flushed.",
    cold: await run(true),
    warm: await run(false),
    memory: process.memoryUsage(),
    cpu: process.cpuUsage(),
    plans,
  };
  const path = resolve(directory, `report-${count}.json`);
  await writeFile(path, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ path, cold: report.cold, warm: report.warm }));
} finally {
  await db.close();
}
