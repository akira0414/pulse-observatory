import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const dataDir = resolve(process.env.DATA_DIR || resolve(root, ".data"));
export const referenceDate = new Date(
  process.env.DEMO_REFERENCE_TIME || "2026-12-30T00:00:00.000Z",
);
if (!Number.isFinite(+referenceDate))
  throw new Error("Invalid DEMO_REFERENCE_TIME");
