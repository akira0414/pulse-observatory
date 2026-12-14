import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import type { Database, Role, User, Log, Value } from "./types.ts";
import { referenceDate } from "./config.ts";
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scryptCallback(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${(await derive(password, salt)).toString("hex")}`;
}
export async function verifyPassword(password: string, encoded: string) {
  const [, salt, key] = encoded.split(":");
  if (!salt || !key) return false;
  const supplied = await derive(password, salt);
  const expected = Buffer.from(key, "hex");
  return (
    expected.length === supplied.length && timingSafeEqual(supplied, expected)
  );
}
export async function seedUsers(
  db: Database,
  passwords: { admin: string; viewer: string },
) {
  for (const role of ["admin", "viewer"] as Role[]) {
    if (passwords[role].length < 12)
      throw new Error(`${role} password must have at least 12 characters`);
    const email = `${role}@example.test`;
    if ((await db.query("SELECT id FROM users WHERE email=$1", [email])).length)
      continue;
    await db.query(
      "INSERT INTO users(id,email,name,role,password_hash) VALUES($1,$2,$3,$4,$5) RETURNING id",
      [
        role,
        email,
        role === "admin" ? "Demo Engineer" : "Demo Viewer",
        role,
        await hashPassword(passwords[role]),
      ],
    );
  }
}
export function* generateLogs(count: number): Generator<Log> {
  const services = [
    "api-gateway",
    "auth-service",
    "payment-service",
    "search-service",
    "worker",
    "notification-service",
    "user-service",
    "inventory-service",
  ];
  const messages = [
    "HTTP request completed",
    "Database connection acquired",
    "Upstream response received",
    "Cache lookup completed",
    "Background task processed",
    "Search query executed",
  ];
  let seed = 2026;
  for (let id = 1; id <= count; id++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const day = Math.min(
      89,
      Math.floor(Math.pow(seed / 4294967296, 0.62) * 90),
    );
    const level = id % 11 === 0 ? "error" : id % 7 === 0 ? "warn" : "info";
    yield {
      id,
      service: services[[0, 0, 0, 0, 1, 2, 2, 3, 3, 4, 5, 6, 7][id % 13]],
      trace_id: `trace-${id.toString(16).padStart(12, "0")}`,
      message:
        level === "error"
          ? "Upstream timeout: retry budget exceeded"
          : level === "warn"
            ? "Response latency above threshold"
            : messages[id % 6],
      region: ["ap-northeast-1", "us-east-1", "ap-southeast-1"][id % 3],
      latency: [42, 18, 165, 8, 86, 215][id % 6] * (1 + (id % 3)),
      level,
      created_at: new Date(
        +referenceDate -
          (90 - day) * 86400000 +
          ((id * 7) % 24) * 3600000 +
          (id % 60) * 60000,
      ).toISOString(),
    };
  }
}
export async function seedLogs(db: Database, count = 20000) {
  await db.transaction(async (tx) => {
    let batch: Log[] = [];
    const flush = async () => {
      if (!batch.length) return;
      const args: Value[] = [];
      const values = batch.map((row) => {
        const start = args.length;
        args.push(...Object.values(row));
        return (
          "(" +
          Array.from({ length: 8 }, (_, i) => "$" + (start + i + 1)).join(",") +
          ")"
        );
      });
      await tx.query(
        "INSERT INTO logs(id,service,trace_id,message,region,latency,level,created_at) VALUES " +
          values.join(",") +
          " ON CONFLICT(id) DO NOTHING RETURNING id",
        args,
      );
      batch = [];
    };
    for (const row of generateLogs(count)) {
      batch.push(row);
      if (batch.length === 1000) await flush();
    }
    await flush();
  });
}
export async function findUser(db: Database, email: string) {
  return (
    await db.query<User & { password_hash: string }>(
      "SELECT * FROM users WHERE email=$1",
      [email],
    )
  )[0];
}
