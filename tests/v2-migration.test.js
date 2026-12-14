import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { openDatabase } from "../server/db.ts";
test("migration preserves legacy tables and is idempotent", async () => {
  mkdirSync(".data", { recursive: true });
  const file = resolve(
    ".data",
    "migration-" + randomBytes(5).toString("hex") + ".db",
  );
  const legacy = new DatabaseSync(file);
  legacy.exec(
    "CREATE TABLE sessions(token TEXT PRIMARY KEY,role TEXT,expires BIGINT);CREATE TABLE jobs(id TEXT PRIMARY KEY,status TEXT);INSERT INTO sessions VALUES('old-session','admin',9999999999999);INSERT INTO jobs VALUES('old-job','completed');",
  );
  legacy.close();
  for (let i = 0; i < 2; i++) {
    const db = await openDatabase("", file);
    try {
      assert.equal((await db.query("SELECT * FROM sessions")).length, 1);
      assert.equal((await db.query("SELECT * FROM jobs")).length, 1);
      assert.equal((await db.query("SELECT * FROM sessions_v2")).length, 0);
      assert.equal(
        (await db.query("SELECT * FROM schema_migrations")).length,
        1,
      );
    } finally {
      await db.close();
    }
  }
});
