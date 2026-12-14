import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../server/db.ts";
import type { Log } from "../server/types.ts";
if (!process.env.DATABASE_URL || !process.env.LEGACY_SQLITE_PATH)
  throw new Error(
    "Set DATABASE_URL and LEGACY_SQLITE_PATH to import backed-up logs into PostgreSQL.",
  );
const legacy = new DatabaseSync(process.env.LEGACY_SQLITE_PATH, {
  readOnly: true,
});
const db = await openDatabase();
let count = 0;
try {
  for (let offset = 0; ; offset += 1000) {
    const rows = legacy
      .prepare("SELECT * FROM logs ORDER BY id LIMIT 1000 OFFSET ?")
      .all(offset) as Log[];
    if (!rows.length) break;
    await db.transaction(async (tx) => {
      for (const row of rows)
        await tx.query(
          "INSERT INTO logs(id,service,trace_id,message,region,latency,level,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO NOTHING RETURNING id",
          [
            row.id,
            row.service,
            row.trace_id,
            row.message,
            row.region,
            row.latency,
            row.level,
            row.created_at,
          ],
        );
    });
    count += rows.length;
  }
  console.log(
    `Read ${count} legacy logs. Accounts, sessions and old job ownership were not imported.`,
  );
} finally {
  legacy.close();
  await db.close();
}
