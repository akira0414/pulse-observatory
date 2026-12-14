import { openDatabase } from "./db.ts";
import { createWorker } from "./worker.ts";
const db = await openDatabase();
const worker = createWorker(db, { elasticUrl: process.env.ELASTICSEARCH_URL });
worker.start();
console.log("PULSE standalone worker started");
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await worker.stop();
  await db.close();
}
process.on("SIGINT", () => void close());
process.on("SIGTERM", () => void close());
