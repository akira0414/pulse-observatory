import { randomBytes } from "node:crypto";
import { mkdir, rename, unlink, open } from "node:fs/promises";
import { resolve } from "node:path";
import { dataDir } from "./config.ts";
import { conditions, filterSchema } from "./filters.ts";
import { createExplorer } from "./explore.ts";
import { csvCell } from "./csv.ts";
import type { Database, Job } from "./types.ts";
export function createWorker(
  db: Database,
  options: {
    elasticUrl?: string;
    exportsDir?: string;
    now?: () => number;
    leaseMs?: number;
    retryMs?: number;
  } = {},
) {
  const explorer = createExplorer(db, options.elasticUrl);
  const now = options.now || Date.now;
  const directory = options.exportsDir || resolve(dataDir, "exports");
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = true;
  async function execute() {
    const stamp = now();
    const token = randomBytes(16).toString("hex");
    const lease = options.leaseMs || 30000;
    await db.query(
      "UPDATE jobs_v2 SET status='failed',error='Worker lease expired after three attempts',updated_at=$1 WHERE status='running' AND lease_until<$2 AND attempts>=3 RETURNING id",
      [new Date(stamp).toISOString(), stamp],
    );
    const selection =
      "SELECT id FROM jobs_v2 WHERE attempts<3 AND ((status='queued' AND next_attempt<=$1) OR (status='running' AND lease_until<$2)) ORDER BY created_at LIMIT 1";
    const query =
      db.dialect === "postgres"
        ? `WITH candidate AS (${selection} FOR UPDATE SKIP LOCKED) UPDATE jobs_v2 SET status='running',attempts=attempts+1,lease_token=$3,lease_until=$4,updated_at=$5 WHERE id=(SELECT id FROM candidate) RETURNING *`
        : `UPDATE jobs_v2 SET status='running',attempts=attempts+1,lease_token=$3,lease_until=$4,updated_at=$5 WHERE id=(${selection}) RETURNING *`;
    const [job] = await db.query<Job>(query, [
      stamp,
      stamp,
      token,
      stamp + lease,
      new Date(stamp).toISOString(),
    ]);
    if (!job) return;
    const filters = filterSchema.parse(JSON.parse(job.filters));
    const { sql, args } = conditions(
      job.type === "reindex" ? filterSchema.parse({}) : filters,
    );
    const [{ total }] = await db.query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM logs WHERE ${sql}`,
      args,
    );
    const update = async (processed: number) => {
      const rows = await db.query(
        "UPDATE jobs_v2 SET processed=$1,progress=$2,lease_until=$3,updated_at=$4 WHERE id=$5 AND lease_token=$6 AND status=$7 RETURNING id",
        [
          processed,
          Math.min(
            99,
            Math.floor((processed / Math.max(1, Number(total))) * 100),
          ),
          now() + lease,
          new Date(now()).toISOString(),
          job.id,
          token,
          "running",
        ],
      );
      if (!rows.length) throw new Error("Worker lost its lease");
    };
    let heartbeatError: Error | undefined;
    const heartbeat = setInterval(
      () => {
        void db
          .query(
            "UPDATE jobs_v2 SET lease_until=$1 WHERE id=$2 AND lease_token=$3 AND status='running' RETURNING id",
            [now() + lease, job.id, token],
          )
          .then((rows) => {
            if (!rows.length)
              heartbeatError = new Error("Worker lost its lease");
          })
          .catch((e) => {
            heartbeatError = e;
          });
      },
      Math.max(100, lease / 3),
    );
    const temporary = resolve(directory, `${job.id}.${token}.tmp`);
    try {
      let result: string;
      let processed = 0;
      if (job.type === "reindex") {
        processed = await explorer.search.index(
          explorer.batches(filterSchema.parse({}), 500),
          async (count) => {
            if (heartbeatError) throw heartbeatError;
            await update(count);
          },
        );
        result = JSON.stringify({ indexed: processed });
      } else {
        await mkdir(directory, { recursive: true });
        const file = await open(temporary, "w");
        try {
          await file.write(
            "\uFEFFid,service,trace_id,message,region,latency,level,created_at\r\n",
          );
          for await (const rows of explorer.batches(filters)) {
            if (heartbeatError) throw heartbeatError;
            await file.write(
              rows
                .map((r) =>
                  [
                    r.id,
                    r.service,
                    r.trace_id,
                    r.message,
                    r.region,
                    r.latency,
                    r.level,
                    r.created_at,
                  ]
                    .map(csvCell)
                    .join(","),
                )
                .join("\r\n") + "\r\n",
            );
            processed += rows.length;
            await update(processed);
          }
        } finally {
          await file.close();
        }
        await update(processed);
        await rename(temporary, resolve(directory, `${job.id}.csv`));
        result = JSON.stringify({ file: `${job.id}.csv`, rows: processed });
      }
      await db.query(
        "UPDATE jobs_v2 SET status='completed',progress=100,processed=$1,result=$2,error=NULL,lease_until=0,updated_at=$3 WHERE id=$4 AND lease_token=$5 RETURNING id",
        [processed, result, new Date(now()).toISOString(), job.id, token],
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Worker failed";
      await db.query(
        "UPDATE jobs_v2 SET status=$1,error=$2,next_attempt=$3,lease_until=0,updated_at=$4 WHERE id=$5 AND lease_token=$6 RETURNING id",
        [
          job.attempts >= 3 ? "failed" : "queued",
          message,
          now() + (options.retryMs ?? 1000) * 2 ** (job.attempts - 1),
          new Date(now()).toISOString(),
          job.id,
          token,
        ],
      );
    } finally {
      clearInterval(heartbeat);
      await unlink(temporary).catch(() => {});
    }
  }
  const tick = () =>
    running ||
    (running = execute().finally(() => {
      running = null;
    }));
  return {
    tick,
    start() {
      stopped = false;
      const loop = async () => {
        if (stopped) return;
        try {
          await tick();
        } catch (e) {
          console.error(e);
        }
        if (!stopped) timer = setTimeout(loop, 1000);
      };
      void loop();
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
