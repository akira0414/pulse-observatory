import { test } from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../server/db.ts";
import { seedLogs } from "../server/seed.ts";
import { createExplorer } from "../server/explore.ts";
import { filterSchema, pageSchema } from "../server/filters.ts";
if (!process.env.TEST_DATABASE_URL || !process.env.TEST_ELASTICSEARCH_URL)
  throw new Error(
    "Real services are required: set TEST_DATABASE_URL and TEST_ELASTICSEARCH_URL. No skip is permitted.",
  );
test("PostgreSQL and Elasticsearch return consistent hits, filters and complete page aggregates", async () => {
  const db = await openDatabase(process.env.TEST_DATABASE_URL);
  try {
    assert.equal(db.dialect, "postgres");
    await seedLogs(db, 20000);
    const sql = createExplorer(db);
    const indexed = createExplorer(db, process.env.TEST_ELASTICSEARCH_URL);
    await indexed.search.index(
      sql.batches(filterSchema.parse({}), 500),
      async () => {},
    );
    assert.equal(await indexed.search.ready(), true);
    for (const filters of [
      {},
      { q: "TIMEOUT", level: "error" },
      { service: "payment-service", region: "us-east-1" },
      { q: "trace-000000000016" },
      { q: "%" },
      { q: "*" },
    ]) {
      const f = pageSchema.parse(filters);
      const a = await sql.explore(f),
        b = await indexed.explore(f);
      assert.equal(b.engine, "Elasticsearch");
      assert.deepEqual(
        b.items.map((r) => r.id),
        a.items.map((r) => r.id),
      );
      assert.equal(b.summary.total, a.summary.total);
      assert.equal(b.summary.errors, a.summary.errors);
      assert.equal(
        b.trend.reduce((n, p) => n + p.total, 0),
        b.summary.total,
      );
      if (b.nextCursor) {
        const next = await indexed.explore({ ...f, cursor: b.nextCursor });
        assert.equal(next.summary.total, b.summary.total);
        assert.ok(next.items.every((r) => !b.items.some((x) => x.id === r.id)));
      }
    }
    // A new adapter (API restart) discovers the persisted alias without reindexing.
    assert.equal(
      await createExplorer(
        db,
        process.env.TEST_ELASTICSEARCH_URL,
      ).search.ready(),
      true,
    );
  } finally {
    await db.close();
  }
});
