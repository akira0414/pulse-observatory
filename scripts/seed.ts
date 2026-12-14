import { openDatabase } from "../server/db.ts";
import { seedUsers, seedLogs } from "../server/seed.ts";
const admin = process.env.ADMIN_PASSWORD,
  viewer = process.env.VIEWER_PASSWORD;
if (!admin || !viewer)
  throw new Error(
    "Set ADMIN_PASSWORD and VIEWER_PASSWORD, or run npm run setup first.",
  );
const db = await openDatabase();
try {
  await seedUsers(db, { admin, viewer });
  const count = Number(process.env.SEED_COUNT) || 20000;
  if (!Number.isInteger(count) || count < 1 || count > 1000000)
    throw new Error("SEED_COUNT must be 1–1000000");
  await seedLogs(db, count);
  const [{ n }] = await db.query<{ n: number }>(
    "SELECT COUNT(*) AS n FROM logs",
  );
  console.log(
    `Seed complete: ${n} logs (${db.kind}). Existing rows/accounts were preserved.`,
  );
} finally {
  await db.close();
}
