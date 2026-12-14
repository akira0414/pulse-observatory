import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { openDatabase } from "../server/db.ts";
import { seedUsers } from "../server/seed.ts";
import { createApp } from "../server/app.ts";
let db, server, base, admin, viewer;
const password = "account-test-password-2026";
const origin = "http://127.0.0.1:5173";
async function request(path, { method = "GET", body, cookie = viewer } = {}) {
  return fetch(base + path, {
    method,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function login(email) {
  const res = await request("/session", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(res.status, 200);
  return res.headers.get("set-cookie").split(";")[0];
}
before(async () => {
  db = await openDatabase("", ":memory:");
  await seedUsers(db, { admin: password, viewer: password });
  server = createApp(db).app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}/api`;
  admin = await login("admin@example.test");
  viewer = await login("viewer@example.test");
});
after(async () => {
  await new Promise((r) => server.close(r));
  await db.close();
});
test("account updates require authentication", async () => {
  assert.equal(
    (
      await request("/account", {
        method: "PATCH",
        cookie: "",
        body: { name: "No", email: "no@example.test" },
      })
    ).status,
    401,
  );
});
test("viewer updates only own display name and response has no password hash", async () => {
  const res = await request("/account", {
    method: "PATCH",
    body: { name: "  Viewer Updated  ", email: "viewer@example.test" },
  });
  assert.equal(res.status, 200);
  const { user } = await res.json();
  assert.deepEqual(Object.keys(user).sort(), ["email", "id", "name", "role"]);
  assert.equal(user.name, "Viewer Updated");
  assert.equal(user.role, "viewer");
  const current = await (await request("/session")).json();
  assert.equal(current.user.name, "Viewer Updated");
  const [other] = await db.query("SELECT name FROM users WHERE id='admin'");
  assert.equal(other.name, "Demo Engineer");
});
test("profile validation rejects role changes, foreign IDs and invalid fields", async () => {
  for (const extra of [
    { role: "admin" },
    { id: "admin" },
    { name: "" },
    { email: "invalid" },
  ])
    assert.equal(
      (
        await request("/account", {
          method: "PATCH",
          body: { name: "Viewer", email: "viewer@example.test", ...extra },
        })
      ).status,
      400,
    );
});
test("email change requires the correct current password", async () => {
  for (const currentPassword of [undefined, "wrong-password"]) {
    const res = await request("/account", {
      method: "PATCH",
      body: {
        name: "Viewer",
        email: "new@example.test",
        ...(currentPassword ? { currentPassword } : {}),
      },
    });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).code, "PASSWORD_CONFIRMATION_REQUIRED");
  }
  assert.equal((await request("/session")).status, 200);
});
test("email uniqueness is enforced", async () => {
  const res = await request("/account", {
    method: "PATCH",
    body: {
      name: "Viewer",
      email: "admin@example.test",
      currentPassword: password,
    },
  });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).code, "EMAIL_IN_USE");
});
test("verified email update persists, preserves own session and revokes other sessions", async () => {
  const oldSession = await login("viewer@example.test");
  const res = await request("/account", {
    method: "PATCH",
    body: {
      name: "Viewer Updated",
      email: "NEW@example.test",
      currentPassword: password,
    },
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).user.email, "new@example.test");
  assert.equal((await request("/session", { cookie: oldSession })).status, 401);
  assert.equal((await request("/session")).status, 200);
  const oldLogin = await request("/session", {
    method: "POST",
    body: { email: "viewer@example.test", password },
  });
  assert.equal(oldLogin.status, 401);
  const newLogin = await login("new@example.test");
  assert.equal((await request("/session", { cookie: newLogin })).status, 200);
});
test("account updates are audited without credentials", async () => {
  const rows = await (await request("/audit", { cookie: admin })).json();
  assert.ok(
    rows.some((r) => r.action === "update_account" && r.user_id === "viewer"),
  );
  assert.ok(!JSON.stringify(rows).includes(password));
});
