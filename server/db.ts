import { DatabaseSync } from "node:sqlite";
import pg from "pg";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { dataDir, root } from "./config.ts";
import type { Database, Value } from "./types.ts";
export async function openDatabase(
  url = process.env.DATABASE_URL,
  file = resolve(dataDir, "pulse.db"),
): Promise<Database> {
  let db: Database;
  if (url) {
    const pool = new pg.Pool({
      connectionString: url,
      max: 10,
      statement_timeout: 30000,
    });
    const wrap = (client: pg.Pool | pg.PoolClient): Database => ({
      kind: "PostgreSQL",
      dialect: "postgres",
      async query<T extends object>(sql: string, params: Value[] = []) {
        return (await client.query(sql, params)).rows as T[];
      },
      async exec(sql) {
        await client.query(sql);
      },
      async transaction(fn) {
        const connection = await pool.connect();
        try {
          await connection.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
          const result = await fn(wrap(connection));
          await connection.query("COMMIT");
          return result;
        } catch (e) {
          await connection.query("ROLLBACK");
          throw e;
        } finally {
          connection.release();
        }
      },
      async close() {
        await pool.end();
      },
    });
    db = wrap(pool);
  } else {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    const sqlite = new DatabaseSync(file);
    sqlite.exec(
      "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;",
    );
    let pending: Promise<unknown> = Promise.resolve();
    db = {
      kind: "SQLite demo",
      dialect: "sqlite",
      async query<T extends object>(sql: string, params: Value[] = []) {
        const args: Value[] = [];
        const prepared = sql.replace(/\$(\d+)/g, (_, n: string) => {
          args.push(params[Number(n) - 1]);
          return "?";
        });
        return sqlite.prepare(prepared).all(...args) as T[];
      },
      async exec(sql) {
        sqlite.exec(sql);
      },
      async transaction(fn) {
        const run = pending.then(async () => {
          sqlite.exec("BEGIN");
          try {
            const result = await fn(db);
            sqlite.exec("COMMIT");
            return result;
          } catch (e) {
            sqlite.exec("ROLLBACK");
            throw e;
          }
        });
        pending = run.catch(() => {});
        return run;
      },
      async close() {
        await pending;
        sqlite.close();
      },
    };
  }
  await db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations(version TEXT PRIMARY KEY,applied_at TEXT NOT NULL)",
  );
  // Each migration is transactional. Start the API/migrator before additional workers.
  for (const name of readdirSync(resolve(root, "server/migrations"))
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    if (
      (
        await db.query(
          "SELECT version FROM schema_migrations WHERE version=$1",
          [name],
        )
      ).length
    )
      continue;
    await db.transaction(async (tx) => {
      await tx.exec(
        readFileSync(resolve(root, "server/migrations", name), "utf8"),
      );
      await tx.query(
        "INSERT INTO schema_migrations(version,applied_at) VALUES($1,$2) ON CONFLICT(version) DO NOTHING RETURNING version",
        [name, new Date().toISOString()],
      );
    });
  }
  return db;
}
