import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { openDatabase } from "../server/db.ts";
import { seedLogs, seedUsers } from "../server/seed.ts";
import { createApp } from "../server/app.ts";
import { createWorker } from "../server/worker.ts";
import { filterSchema } from "../server/filters.ts";
let db, service, worker, server, base, adminCookie, viewerCookie;
const password = "test-password-2026";
const origin = "http://127.0.0.1:5173";
const exportsDir = resolve(
  ".data",
  "test-exports-" + randomBytes(5).toString("hex"),
);
async function request(
  path,
  { cookie = adminCookie, method = "GET", body, requestOrigin = origin } = {},
) {
  return fetch(base + path, {
    method,
    headers: {
      Origin: requestOrigin,
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function login(email = "admin@example.test") {
  const response = await request("/session", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(response.status, 200);
  assert.ok(response.headers.get("set-cookie").includes("HttpOnly"));
  assert.ok(response.headers.get("set-cookie").includes("SameSite=Strict"));
  return response.headers.get("set-cookie").split(";")[0];
}
before(async () => {
  db = await openDatabase("", ":memory:");
  await seedLogs(db, 500);
  await seedUsers(db, { admin: password, viewer: password });
  service = createApp(db, { origin, exportsDir });
  worker = createWorker(db, { exportsDir });
  server = service.app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}/api`;
  adminCookie = await login();
  viewerCookie = await login("viewer@example.test");
});
after(async () => {
  await worker.stop();
  await new Promise((r) => server.close(r));
  await db.close();
});
test("anonymous protection, health and OpenAPI are available", async () => {
  assert.equal((await request("/explore", { cookie: "" })).status, 401);
  assert.equal((await request("/health", { cookie: "" })).status, 200);
  const docs = await (await request("/openapi", { cookie: "" })).json();
  assert.ok(docs.paths["/explore"]);
  assert.ok(docs.paths["/saved-searches/{id}"]);
  assert.equal((await request("/docs", { cookie: "" })).status, 200);
});
test("server owns roles, wrong credentials and foreign origins are rejected", async () => {
  assert.equal(
    (
      await request("/session", {
        method: "POST",
        body: { email: "viewer@example.test", password, role: "admin" },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/session", {
        method: "POST",
        body: { email: "admin@example.test", password: "wrong" },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request("/jobs", {
        method: "POST",
        requestOrigin: "https://foreign.example",
        body: { type: "export" },
      })
    ).status,
    403,
  );
});
test("viewer read access; export and audit protected", async () => {
  assert.equal(
    (await request("/explore", { cookie: viewerCookie })).status,
    200,
  );
  assert.equal(
    (
      await request("/jobs", {
        method: "POST",
        cookie: viewerCookie,
        body: { type: "export" },
      })
    ).status,
    403,
  );
  assert.equal((await request("/audit", { cookie: viewerCookie })).status, 403);
  assert.equal(
    (await request("/jobs/not-there/download", { cookie: viewerCookie }))
      .status,
    403,
  );
});
test("date/id keyset order has no duplicate rows and invalid cursors are rejected", async () => {
  const a = await (await request("/explore?limit=20")).json();
  const b = await (
    await request(
      "/explore?limit=20&cursor=" + a.nextCursor + "&includeSummary=false",
    )
  ).json();
  assert.equal(a.items.length, 20);
  assert.equal(b.items.length, 20);
  const ids = new Set(a.items.map((r) => r.id));
  assert.ok(b.items.every((r) => !ids.has(r.id)));
  assert.ok(
    a.items.every((r, i) => !i || r.created_at <= a.items[i - 1].created_at),
  );
  assert.equal(b.summary, undefined);
  assert.equal((await request("/explore?cursor=garbage")).status, 400);
  assert.equal((await request("/explore?limit=10000")).status, 400);
});
test("search, service, region and aggregation agree on the same result set", async () => {
  const data = await (
    await request("/explore?level=error&q=TIMEOUT&service=payment-service")
  ).json();
  assert.ok(data.items.length > 0);
  assert.ok(
    data.items.every(
      (r) => r.level === "error" && r.service === "payment-service",
    ),
  );
  assert.equal(
    data.summary.total,
    data.trend.reduce((n, p) => n + p.total, 0),
  );
  assert.equal(data.summary.errors, data.summary.total);
  assert.equal(
    data.services.reduce((n, s) => n + s.total, 0),
    data.summary.total,
  );
  const region = data.items[0].region;
  const filtered = await (await request("/explore?region=" + region)).json();
  assert.ok(filtered.items.every((r) => r.region === region));
  const facets = await (await request("/facets")).json();
  assert.equal(facets.services.length, 8);
});
test("trace exact match and special characters remain literal", async () => {
  const first = await (await request("/explore")).json();
  const traced = await (
    await request("/explore?trace=" + first.items[0].trace_id)
  ).json();
  assert.equal(traced.summary.total, 1);
  for (const q of ["' OR 1=1--", "%", "_", "*", "?"]) {
    const result = await (
      await request("/explore?q=" + encodeURIComponent(q))
    ).json();
    assert.equal(result.summary.total, 0);
  }
});
test("dashboard cache and compatibility endpoints", async () => {
  const first = await (await request("/explore?days=7")).json();
  const next = await (await request("/explore?days=7")).json();
  assert.equal(first.cached, false);
  assert.equal(next.cached, true);
  assert.equal((await request("/dashboard")).status, 200);
  assert.equal((await request("/logs")).status, 200);
  const legacy = await (await request("/logs?limit=10")).json();
  assert.equal(typeof legacy.nextCursor, "number");
  const older = await (
    await request("/logs?limit=10&before=" + legacy.nextCursor)
  ).json();
  assert.ok(older.items.every((row) => row.id < legacy.nextCursor));
  assert.equal((await request("/logs/1")).status, 200);
  assert.equal((await request("/logs/99999999")).status, 404);
});
test("saved-search CRUD is isolated by user", async () => {
  const response = await request("/saved-searches", {
    method: "POST",
    body: {
      name: "Payment errors",
      filters: { level: "error", service: "payment-service" },
    },
  });
  assert.equal(response.status, 201);
  const saved = await response.json();
  assert.equal((await (await request("/saved-searches")).json()).length, 1);
  assert.equal(
    (await (await request("/saved-searches", { cookie: viewerCookie })).json())
      .length,
    0,
  );
  assert.equal(
    (
      await request("/saved-searches/" + saved.id, {
        method: "PATCH",
        cookie: viewerCookie,
        body: { name: "hijack" },
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request("/saved-searches/" + saved.id, {
        method: "PATCH",
        body: { name: "Renamed" },
      })
    ).status,
    200,
  );
  assert.equal(
    (await request("/saved-searches/" + saved.id, { method: "DELETE" })).status,
    204,
  );
  assert.equal(
    (
      await request("/saved-searches", {
        method: "POST",
        body: { name: "", filters: {} },
      })
    ).status,
    400,
  );
});
test("filtered CSV export persists across sign-out and another sign-in", async () => {
  const created = await request("/jobs", {
    method: "POST",
    body: {
      type: "export",
      filters: { level: "error", service: "payment-service" },
    },
  });
  assert.equal(created.status, 202);
  const job = await created.json();
  assert.equal((await request(`/jobs/${job.id}/download`)).status, 409);
  await worker.tick();
  const jobs = await (await request("/jobs")).json();
  const ready = jobs.find((j) => j.id === job.id);
  assert.equal(ready.status, "completed");
  assert.equal(ready.progress, 100);
  assert.equal(ready.attempts, 1);
  const expected = await (
    await request("/explore?level=error&service=payment-service")
  ).json();
  assert.equal(ready.processed, expected.summary.total);
  const csv = await readFile(resolve(exportsDir, `${job.id}.csv`), "utf8");
  assert.equal(
    csv.split("\r\n").filter(Boolean).length - 1,
    expected.summary.total,
  );
  assert.ok(csv.includes('"error"'));
  assert.equal((await request("/session", { method: "DELETE" })).status, 204);
  const old = adminCookie;
  adminCookie = await login();
  assert.equal((await request("/jobs", { cookie: old })).status, 401);
  const download = await request(`/jobs/${job.id}/download`);
  assert.equal(download.status, 200);
  assert.ok(download.headers.get("content-type").includes("text/csv"));
});
test("two workers do not claim the same job", async () => {
  const job = await (
    await request("/jobs", {
      method: "POST",
      body: { type: "export", filters: { days: 7 } },
    })
  ).json();
  const second = createWorker(db, { exportsDir });
  await Promise.all([worker.tick(), second.tick()]);
  await second.stop();
  const [row] = await db.query("SELECT * FROM jobs_v2 WHERE id=$1", [job.id]);
  assert.equal(row.attempts, 1);
  assert.equal(row.status, "completed");
});
test("expired lease is recovered, failed jobs retry at most three times", async () => {
  const time = new Date().toISOString();
  await db.query(
    "INSERT INTO jobs_v2(id,owner_id,type,status,filters,attempts,lease_until,created_at,updated_at) VALUES('leased','admin','export','running',$1,1,0,$2,$3) RETURNING id",
    [JSON.stringify(filterSchema.parse({})), time, time],
  );
  await worker.tick();
  const [recovered] = await db.query("SELECT * FROM jobs_v2 WHERE id='leased'");
  assert.equal(recovered.status, "completed");
  assert.equal(recovered.attempts, 2);
  await db.query(
    "INSERT INTO jobs_v2(id,owner_id,type,status,filters,created_at,updated_at) VALUES('retry','admin','reindex','queued',$1,$2,$3) RETURNING id",
    [JSON.stringify(filterSchema.parse({})), time, time],
  );
  const retry = createWorker(db, { exportsDir, retryMs: 0 });
  for (let i = 0; i < 4; i++) await retry.tick();
  await retry.stop();
  const [failed] = await db.query("SELECT * FROM jobs_v2 WHERE id='retry'");
  assert.equal(failed.status, "failed");
  assert.equal(failed.attempts, 3);
  assert.ok(failed.error.includes("not configured"));
});
test("unconfigured search index, audit and structured errors", async () => {
  assert.equal(
    (await request("/jobs", { method: "POST", body: { type: "reindex" } }))
      .status,
    409,
  );
  const response = await request("/not-found");
  const failure = await response.json();
  assert.equal(response.status, 404);
  assert.equal(failure.code, "NOT_FOUND");
  assert.equal(response.headers.get("x-request-id"), failure.requestId);
  const audit = await (await request("/audit")).json();
  assert.ok(audit.some((e) => e.action === "download_export"));
});

test("a different administrator cannot download another account export", async () => {
  await db.query(
    "INSERT INTO users(id,email,name,role,password_hash) SELECT 'other-admin','other@example.test','Other','admin',password_hash FROM users WHERE id='admin' RETURNING id",
  );
  const other = await login("other@example.test");
  const [job] = await db.query(
    "SELECT id FROM jobs_v2 WHERE owner_id='admin' AND type='export' AND status='completed' LIMIT 1",
  );
  assert.equal(
    (await request(`/jobs/${job.id}/download`, { cookie: other })).status,
    404,
  );
});
test("expired sessions no longer authorize requests", async () => {
  await db.query(
    "UPDATE sessions_v2 SET expires=0 WHERE user_id=$1 RETURNING token",
    ["viewer"],
  );
  assert.equal(
    (await request("/explore", { cookie: viewerCookie })).status,
    401,
  );
});
