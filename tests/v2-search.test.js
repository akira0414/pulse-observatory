import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { createExplorer } from "../server/explore.ts";
import { openDatabase } from "../server/db.ts";
import { seedLogs } from "../server/seed.ts";
import { pageSchema } from "../server/filters.ts";
import { createSearch } from "../server/elastic.ts";
test("search failure recomputes hits and dashboard together using SQL", async () => {
  const upstream = express();
  upstream.get("/_alias/pulse-current", (_req, res) => res.json({}));
  upstream.post("/pulse-current/_search", (_req, res) =>
    res.status(503).json({ error: "down" }),
  );
  const server = upstream.listen(0, "127.0.0.1");
  await once(server, "listening");
  const db = await openDatabase("", ":memory:");
  try {
    await seedLogs(db, 100);
    const explorer = createExplorer(
      db,
      `http://127.0.0.1:${server.address().port}`,
    );
    const result = await explorer.explore(
      pageSchema.parse({ level: "error", q: "timeout" }),
    );
    assert.equal(result.engine, "SQL fallback");
    assert.ok(result.items.length > 0);
    assert.equal(result.summary.total, result.summary.errors);
    assert.equal(
      result.trend.reduce((n, p) => n + p.total, 0),
      result.summary.total,
    );
  } finally {
    await db.close();
    await new Promise((r) => server.close(r));
  }
});

test("ES adapter batches index, swaps alias and uses complete aggregation totals", async () => {
  const mock = express();
  mock.use(express.text({ type: () => true, limit: "2mb" }));
  let active = false;
  let lastQuery;
  const batches = [];
  let swapped;
  mock.get("/_alias/pulse-current", (_req, res) =>
    active ? res.json({}) : res.status(404).json({}),
  );
  mock.put("/:index", (req, res) => {
    assert.equal(
      JSON.parse(req.body).mappings.properties.message.type,
      "wildcard",
    );
    res.json({ acknowledged: true });
  });
  mock.post("/_bulk", (req, res) => {
    batches.push(req.body.trim().split("\n").length / 2);
    res.json({ errors: false });
  });
  mock.post("/:index/_refresh", (_req, res) => res.json({}));
  mock.post("/_aliases", (req, res) => {
    swapped = JSON.parse(req.body);
    active = true;
    res.json({ acknowledged: true });
  });
  const rows = [3, 2, 1].map((id) => ({
    id,
    created_at: `2026-12-0${id}T00:00:00.000Z`,
    service: "worker",
    trace_id: `trace-${id}`,
    message: "timeout",
    region: "us-east-1",
    latency: 50,
    level: "error",
  }));
  mock.post("/pulse-current/_search", (req, res) => {
    lastQuery = JSON.parse(req.body);
    res.json({
      hits: { total: { value: 3 }, hits: rows.map((_source) => ({ _source })) },
      aggregations: {
        total: { value: 10 },
        latency: { value: 50 },
        errors: { doc_count: 10 },
        service_count: { value: 1 },
        days: {
          buckets: [
            {
              key_as_string: "2026-12-03",
              doc_count: 10,
              latency: { value: 50 },
              errors: { doc_count: 10 },
            },
          ],
        },
        services: {
          buckets: [
            {
              key: "worker",
              doc_count: 10,
              latency: { value: 50 },
              errors: { doc_count: 10 },
            },
          ],
        },
      },
    });
  });
  const server = mock.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const search = createSearch(`http://127.0.0.1:${server.address().port}`);
    async function* generate() {
      for (const n of [500, 500, 1])
        yield Array.from({ length: n }, (_, id) => ({ ...rows[0], id }));
    }
    const progress = [];
    await search.index(generate(), async (n) => {
      progress.push(n);
    });
    assert.deepEqual(batches, [500, 500, 1]);
    assert.deepEqual(progress, [500, 1000, 1001]);
    assert.equal(swapped.actions[1].add.alias, "pulse-current");
    assert.equal(await search.ready(), true);
    const result = await search.explore(
      pageSchema.parse({ q: "time*out", level: "error", limit: 2 }),
    );
    assert.equal(result.items.length, 2);
    assert.equal(result.summary.total, 10);
    assert.ok(lastQuery.aggs.total);
    assert.ok(lastQuery.post_filter);
    assert.ok(JSON.stringify(lastQuery).includes("time\\\\*out"));
  } finally {
    await new Promise((r) => server.close(r));
  }
});
