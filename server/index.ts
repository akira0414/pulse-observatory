import { openDatabase } from "./db.ts";
import { createApp } from "./app.ts";
const db = await openDatabase();
const service = createApp(db, {
  origin: process.env.APP_ORIGIN,
  elasticUrl: process.env.ELASTICSEARCH_URL,
  secure: process.env.COOKIE_SECURE === "true",
  log: process.env.LOG_REQUESTS === "true",
});
const port = Number(process.env.PORT) || 3001;
const server = service.app.listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log(`PULSE API: http://127.0.0.1:${port}`),
);
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.close();
}
process.on("SIGINT", () => void close());
process.on("SIGTERM", () => void close());
