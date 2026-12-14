import { z } from "zod";
import { referenceDate } from "./config.ts";
import type { Value } from "./types.ts";
export const filterSchema = z.object({
  q: z.string().trim().max(100).default(""),
  level: z.enum(["all", "info", "warn", "error"]).default("all"),
  days: z.coerce
    .number()
    .int()
    .refine((n) => [7, 30, 90].includes(n))
    .default(90),
  service: z.string().max(100).default(""),
  region: z.string().max(100).default(""),
  trace: z.string().max(100).default(""),
});
export const pageSchema = filterSchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(300).optional(),
  includeSummary: z.enum(["true", "false"]).default("true"),
});
export type Filters = z.infer<typeof filterSchema>;
export type PageFilters = z.infer<typeof pageSchema>;
export function parseCursor(
  cursor?: string,
): { date: string; id: number } | null {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString());
    return z
      .object({ date: z.string().datetime(), id: z.number().int().positive() })
      .strict()
      .parse(value);
  } catch {
    throw Object.assign(new Error("分頁游標無效"), {
      status: 400,
      code: "INVALID_CURSOR",
    });
  }
}
export const encodeCursor = (row: { created_at: string; id: number }) =>
  Buffer.from(JSON.stringify({ date: row.created_at, id: row.id })).toString(
    "base64url",
  );
export function conditions(f: Filters, cursor?: string) {
  const args: Value[] = [];
  const clauses: string[] = [];
  const add = (column: string, op: string, value: Value) => {
    args.push(value);
    clauses.push(`${column} ${op} $${args.length}`);
  };
  add(
    "created_at",
    ">=",
    new Date(+referenceDate - f.days * 86400000).toISOString(),
  );
  add("created_at", "<", referenceDate.toISOString());
  for (const key of ["level", "service", "region", "trace"] as const) {
    const v = f[key];
    if (v && v !== "all") add(key === "trace" ? "trace_id" : key, "=", v);
  }
  if (f.q) {
    const pattern = `%${f.q.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;
    const i = args.length + 1;
    clauses.push(
      `(LOWER(service) LIKE $${i} ESCAPE '\\' OR LOWER(message) LIKE $${i + 1} ESCAPE '\\' OR LOWER(trace_id) LIKE $${i + 2} ESCAPE '\\')`,
    );
    args.push(pattern, pattern, pattern);
  }
  const before = parseCursor(cursor);
  if (before) {
    const i = args.length + 1;
    clauses.push(
      `(created_at < $${i} OR (created_at = $${i + 1} AND id < $${i + 2}))`,
    );
    args.push(before.date, before.date, before.id);
  }
  return { sql: clauses.join(" AND "), args };
}
