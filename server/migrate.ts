import { openDatabase } from "./db.ts";
const db = await openDatabase();
await db.close();
console.log("Migrations complete.");
