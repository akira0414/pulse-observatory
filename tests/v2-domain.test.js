import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pageSchema,
  conditions,
  encodeCursor,
  parseCursor,
} from "../server/filters.ts";
import { csvCell } from "../server/csv.ts";
import { hashPassword, verifyPassword, generateLogs } from "../server/seed.ts";
test("reject unsupported range, excessive page and invalid levels", () => {
  for (const input of [
    { days: 1 },
    { limit: 1000 },
    { level: "critical" },
    { q: "x".repeat(101) },
  ])
    assert.equal(pageSchema.safeParse(input).success, false);
});
test("SQL binding escapes literal wildcards and supports repeated placeholders", () => {
  const f = pageSchema.parse({ q: "%' OR 1=1--", service: "worker" });
  const { sql, args } = conditions(f);
  assert.ok(!sql.includes(f.q));
  assert.ok(args.some((a) => String(a).includes("\\%")));
  assert.ok(sql.includes("LOWER(trace_id)"));
});
test("composite cursor roundtrip, invalid data rejected", () => {
  const row = { created_at: "2026-12-01T00:00:00.000Z", id: 2 };
  assert.deepEqual(parseCursor(encodeCursor(row)), {
    date: row.created_at,
    id: 2,
  });
  assert.throws(() => parseCursor("invalid"));
});
test("CSV quotes and formula protection", () => {
  assert.equal(csvCell("=1+1"), '"\'=1+1"');
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});
test("passwords use distinct salts and verify correctly", async () => {
  const a = await hashPassword("a-long-test-password"),
    b = await hashPassword("a-long-test-password");
  assert.notEqual(a, b);
  assert.equal(await verifyPassword("a-long-test-password", a), true);
  assert.equal(await verifyPassword("bad", a), false);
});
test("demo generator is reproducible, bounded and has unique IDs", () => {
  const a = [...generateLogs(100)],
    b = [...generateLogs(100)];
  assert.deepEqual(a, b);
  assert.equal(new Set(a.map((r) => r.id)).size, 100);
  assert.ok(a.every((r) => r.latency >= 0 && r.created_at < "2026-12-30"));
});
