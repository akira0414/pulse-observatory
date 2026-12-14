if (process.env.LEGACY_SQLITE_PATH) await import("./import-legacy.ts");
await import("./seed.ts");
const { openDatabase } = await import("../server/db.ts");
const { filterSchema } = await import("../server/filters.ts");
const db = await openDatabase();
try {
  const time = new Date().toISOString();
  await db.query(
    "INSERT INTO jobs_v2(id,owner_id,type,status,filters,created_at,updated_at) VALUES('bootstrap-index','admin','reindex','queued',$1,$2,$3) ON CONFLICT(id) DO NOTHING RETURNING id",
    [JSON.stringify(filterSchema.parse({})), time, time],
  );
} finally {
  await db.close();
}
