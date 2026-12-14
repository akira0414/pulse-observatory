import express from "express";
import type { Request, Response, NextFunction } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createHash, randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { z } from "zod";
import { dataDir, root, referenceDate } from "./config.ts";
import { createExplorer } from "./explore.ts";
import { filterSchema, pageSchema } from "./filters.ts";
import { findUser, verifyPassword, hashPassword } from "./seed.ts";
import { openapi } from "./openapi.ts";
import type { Database, User, Log, Job } from "./types.ts";
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
const user = (req: Request) => (req as Request & { user: User }).user;
type AppOptions = {
  origin?: string;
  elasticUrl?: string;
  secure?: boolean;
  exportsDir?: string;
  log?: boolean;
};
export function createApp(db: Database, options: AppOptions = {}) {
  const app = express();
  const explorer = createExplorer(db, options.elasticUrl);
  const origin = options.origin || "http://127.0.0.1:5173";
  const dummy = hashPassword(randomBytes(24).toString("hex"));
  const stats = { requests: 0, errors: 0 };
  if (process.env.RENDER === "true") app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.disable("etag");
  app.use(helmet());
  app.use("/api", (req, res, next) => {
    const id = randomBytes(8).toString("hex");
    res.locals.requestId = id;
    res.setHeader("X-Request-ID", id);
    res.setHeader("Cache-Control", "no-store");
    const started = performance.now();
    stats.requests++;
    res.on("finish", () => {
      if (res.statusCode >= 500) stats.errors++;
      if (options.log)
        console.log(
          JSON.stringify({
            requestId: id,
            method: req.method,
            path: req.path,
            status: res.statusCode,
            durationMs: +(performance.now() - started).toFixed(2),
          }),
        );
    });
    next();
  });
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: 240,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (_req, res) =>
        res.status(429).json({
          error: "請求過於頻繁",
          code: "RATE_LIMITED",
          requestId: res.locals.requestId,
        }),
    }),
  );
  app.use(express.json({ limit: "16kb" }));
  app.use("/api", (req, res, next) => {
    if (
      ["POST", "PATCH", "PUT", "DELETE"].includes(req.method) &&
      req.headers.origin !== origin
    )
      return res.status(403).json({
        error: "Origin rejected",
        code: "ORIGIN_REJECTED",
        requestId: res.locals.requestId,
      });
    next();
  });
  app.get("/api/health", async (_req, res) => {
    await db.query("SELECT 1 AS ok");
    res.json({
      status: "ok",
      database: db.kind,
      search: (await explorer.search.ready())
        ? "Elasticsearch"
        : "SQL fallback",
      referenceDate: referenceDate.toISOString(),
      demo: true,
    });
  });
  const require = createRequire(import.meta.url);
  const swaggerDir = dirname(require.resolve("swagger-ui-dist/swagger-ui.css"));
  app.get("/api/openapi", (_req, res) => res.json(openapi));
  app.get("/api/docs/init.js", (_req, res) =>
    res
      .type("application/javascript")
      .send(
        "window.onload=()=>SwaggerUIBundle({url:'/api/openapi',dom_id:'#swagger-ui',withCredentials:true,persistAuthorization:false});",
      ),
  );
  app.use("/api/docs-assets", express.static(swaggerDir));
  app.get("/api/docs", (_req, res) =>
    res
      .type("html")
      .send(
        '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PULSE API</title><link rel="stylesheet" href="/api/docs-assets/swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="/api/docs-assets/swagger-ui-bundle.js"></script><script src="/api/docs/init.js"></script></body></html>',
      ),
  );
  const audit = async (u: User, action: string, resource: string) => {
    await db.query(
      "INSERT INTO audit_events(id,user_id,action,resource,created_at) VALUES($1,$2,$3,$4,$5) RETURNING id",
      [
        randomBytes(12).toString("hex"),
        u.id,
        action,
        resource,
        new Date().toISOString(),
      ],
    );
  };
  app.post(
    "/api/session",
    rateLimit({
      windowMs: 60000,
      limit: 10,
      legacyHeaders: false,
      handler: (_req, res) =>
        res.status(429).json({
          error: "登入嘗試過於頻繁",
          code: "LOGIN_RATE_LIMITED",
          requestId: res.locals.requestId,
        }),
    }),
    async (req, res) => {
      const input = z
        .object({
          email: z
            .email()
            .max(254)
            .transform((v) => v.toLowerCase()),
          password: z.string().min(1).max(128),
        })
        .strict()
        .parse(req.body);
      const account = await findUser(db, input.email);
      if (
        !(await verifyPassword(
          input.password,
          account?.password_hash || (await dummy),
        )) ||
        !account
      )
        return res.status(401).json({
          error: "帳號或密碼不正確",
          code: "INVALID_CREDENTIALS",
          requestId: res.locals.requestId,
        });
      const token = randomBytes(32).toString("hex");
      const expires = Date.now() + 3600000;
      await db.query(
        "DELETE FROM sessions_v2 WHERE expires<$1 RETURNING token",
        [Date.now()],
      );
      await db.query(
        "INSERT INTO sessions_v2(token,user_id,expires) VALUES($1,$2,$3) RETURNING token",
        [digest(token), account.id, expires],
      );
      res.cookie("pulse_session", token, {
        httpOnly: true,
        sameSite: "strict",
        secure: Boolean(options.secure),
        maxAge: 3600000,
        path: "/api",
      });
      await audit(account, "login", "session");
      res.json({
        role: account.role,
        user: {
          id: account.id,
          email: account.email,
          name: account.name,
          role: account.role,
        },
        expiresAt: new Date(expires).toISOString(),
      });
    },
  );
  app.use("/api", async (req, res, next) => {
    const token = (req.headers.cookie || "")
      .split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("pulse_session="))
      ?.slice(14);
    const [account] = token
      ? await db.query<User>(
          "SELECT u.id,u.email,u.name,u.role FROM users u JOIN sessions_v2 s ON s.user_id=u.id WHERE s.token=$1 AND s.expires>$2",
          [digest(token), Date.now()],
        )
      : [];
    if (!account)
      return res.status(401).json({
        error: "請先登入，或工作階段已過期",
        code: "UNAUTHORIZED",
        requestId: res.locals.requestId,
      });
    Object.assign(req, { user: account });
    next();
  });
  const admin = (req: Request, res: Response, next: NextFunction) =>
    user(req).role === "admin"
      ? next()
      : res.status(403).json({
          error: "需要管理員權限",
          code: "FORBIDDEN",
          requestId: res.locals.requestId,
        });
  app.get("/api/session", (req, res) =>
    res.json({ role: user(req).role, user: user(req) }),
  );
  app.patch("/api/account", async (req, res) => {
    if (process.env.PUBLIC_DEMO === "true" && user(req).id === "viewer")
      return res.status(403).json({
        error: "公開示範帳號的資料無法變更",
        code: "FORBIDDEN",
        requestId: res.locals.requestId,
      });
    const input = z
      .object({
        name: z.string().trim().min(1).max(80),
        email: z
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
        currentPassword: z.string().min(1).max(128).optional(),
      })
      .strict()
      .parse(req.body);
    const current = user(req);
    const emailChanged = input.email !== current.email;
    if (emailChanged) {
      const [stored] = await db.query<{ password_hash: string }>(
        "SELECT password_hash FROM users WHERE id=$1",
        [current.id],
      );
      if (
        !input.currentPassword ||
        !(await verifyPassword(input.currentPassword, stored.password_hash))
      )
        return res.status(403).json({
          error: "變更電子郵件需輸入正確的目前密碼",
          code: "PASSWORD_CONFIRMATION_REQUIRED",
          requestId: res.locals.requestId,
        });
      const existing = await db.query(
        "SELECT id FROM users WHERE email=$1 AND id<>$2",
        [input.email, current.id],
      );
      if (existing.length)
        return res.status(409).json({
          error: "此電子郵件已被其他帳號使用",
          code: "EMAIL_IN_USE",
          requestId: res.locals.requestId,
        });
    }
    let updated: User;
    try {
      updated = await db.transaction(async (tx) => {
        const [record] = await tx.query<User>(
          "UPDATE users SET name=$1,email=$2 WHERE id=$3 RETURNING id,email,name,role",
          [input.name, input.email, current.id],
        );
        if (emailChanged) {
          const token = (req.headers.cookie || "")
            .split(";")
            .map((v) => v.trim())
            .find((v) => v.startsWith("pulse_session="))!
            .slice(14);
          await tx.query(
            "DELETE FROM sessions_v2 WHERE user_id=$1 AND token<>$2 RETURNING token",
            [current.id, digest(token)],
          );
        }
        return record;
      });
    } catch (error) {
      const failure = error as Error & { code?: string; errcode?: number };
      if (failure.code === "23505" || failure.errcode === 2067)
        return res.status(409).json({
          error: "此電子郵件已被其他帳號使用",
          code: "EMAIL_IN_USE",
          requestId: res.locals.requestId,
        });
      throw error;
    }
    await audit(updated, "update_account", current.id);
    res.json({ user: updated });
  });
  app.delete("/api/session", async (req, res) => {
    const token = (req.headers.cookie || "")
      .split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("pulse_session="))!
      .slice(14);
    await db.query("DELETE FROM sessions_v2 WHERE token=$1 RETURNING token", [
      digest(token),
    ]);
    res.clearCookie("pulse_session", { path: "/api" });
    res.sendStatus(204);
  });
  app.get("/api/explore", async (req, res) =>
    res.json({
      ...(await explorer.explore(pageSchema.parse(req.query))),
      requestId: res.locals.requestId,
    }),
  );
  app.get("/api/logs", async (req, res) => {
    const legacy = z
      .object({ before: z.coerce.number().int().positive().optional() })
      .parse(req.query);
    const f = pageSchema.parse(req.query);
    const { conditions } = await import("./filters.ts");
    const { sql, args } = conditions(f);
    const before = legacy.before ? ` AND id<$${args.length + 1}` : "";
    if (legacy.before) args.push(legacy.before);
    const rows = await db.query<Log>(
      `SELECT * FROM logs WHERE ${sql}${before} ORDER BY id DESC LIMIT $${args.length + 1}`,
      [...args, f.limit + 1],
    );
    res.json({
      items: rows.slice(0, f.limit),
      nextCursor: rows.length > f.limit ? rows[f.limit - 1].id : null,
      engine: "SQL",
      durationMs: 0,
    });
  });
  app.get("/api/dashboard", async (req, res) => {
    const result = await explorer.explore(pageSchema.parse(req.query));
    res.json({
      summary: result.summary,
      trend: result.trend,
      services: result.services,
      cached: result.cached,
      engine: result.engine,
    });
  });
  app.get("/api/logs/:id", async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const [row] = await db.query<Log>("SELECT * FROM logs WHERE id=$1", [id]);
    if (!row)
      return res.status(404).json({
        error: "找不到日誌",
        code: "NOT_FOUND",
        requestId: res.locals.requestId,
      });
    res.json(row);
  });
  app.get("/api/facets", async (_req, res) =>
    res.json({
      services: (
        await db.query<{ service: string }>(
          "SELECT DISTINCT service FROM logs ORDER BY service",
        )
      ).map((x) => x.service),
      regions: (
        await db.query<{ region: string }>(
          "SELECT DISTINCT region FROM logs ORDER BY region",
        )
      ).map((x) => x.region),
    }),
  );
  app.get("/api/system", async (_req, res) => {
    const [{ n }] = await db.query<{ n: number }>(
      "SELECT COUNT(*) AS n FROM logs",
    );
    res.json({
      database: db.kind,
      search: (await explorer.search.ready())
        ? "Elasticsearch"
        : "SQL fallback",
      requests: stats.requests,
      errors: stats.errors,
      cacheEntries: explorer.cacheEntries,
      uptimeSeconds: Math.floor(process.uptime()),
      queue: "Database-backed / leased standalone worker",
      dataset: `${Number(n).toLocaleString("en-US")} demo logs`,
      referenceDate: referenceDate.toISOString(),
    });
  });
  app.get("/api/audit", admin, async (_req, res) =>
    res.json(
      await db.query(
        "SELECT id,user_id,action,resource,created_at FROM audit_events ORDER BY created_at DESC LIMIT 50",
      ),
    ),
  );
  app.get("/api/saved-searches", async (req, res) => {
    const rows = await db.query<{
      id: string;
      name: string;
      filters: string;
      created_at: string;
    }>(
      "SELECT id,name,filters,created_at FROM saved_searches WHERE owner_id=$1 ORDER BY created_at DESC",
      [user(req).id],
    );
    res.json(rows.map((r) => ({ ...r, filters: JSON.parse(r.filters) })));
  });
  app.post("/api/saved-searches", async (req, res) => {
    const input = z
      .object({ name: z.string().trim().min(1).max(80), filters: filterSchema })
      .strict()
      .parse(req.body);
    const id = randomBytes(12).toString("hex");
    await db.query(
      "INSERT INTO saved_searches(id,owner_id,name,filters,created_at) VALUES($1,$2,$3,$4,$5) RETURNING id",
      [
        id,
        user(req).id,
        input.name,
        JSON.stringify(input.filters),
        new Date().toISOString(),
      ],
    );
    res.status(201).json({ id, ...input });
  });
  app.patch("/api/saved-searches/:id", async (req, res) => {
    const { name } = z
      .object({ name: z.string().trim().min(1).max(80) })
      .strict()
      .parse(req.body);
    const rows = await db.query(
      "UPDATE saved_searches SET name=$1 WHERE id=$2 AND owner_id=$3 RETURNING id,name",
      [name, String(req.params.id), user(req).id],
    );
    if (!rows.length)
      return res.status(404).json({
        error: "找不到搜尋條件",
        code: "NOT_FOUND",
        requestId: res.locals.requestId,
      });
    res.json(rows[0]);
  });
  app.delete("/api/saved-searches/:id", async (req, res) => {
    const rows = await db.query(
      "DELETE FROM saved_searches WHERE id=$1 AND owner_id=$2 RETURNING id",
      [String(req.params.id), user(req).id],
    );
    if (!rows.length)
      return res.status(404).json({
        error: "找不到搜尋條件",
        code: "NOT_FOUND",
        requestId: res.locals.requestId,
      });
    res.sendStatus(204);
  });
  const jobFields =
    "id,type,status,error,progress,processed,attempts,created_at,updated_at";
  app.get("/api/jobs", async (req, res) =>
    res.json(
      await db.query(
        `SELECT ${jobFields} FROM jobs_v2 WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 20`,
        [user(req).id],
      ),
    ),
  );
  app.post("/api/jobs", admin, async (req, res) => {
    const input = z
      .object({
        type: z.enum(["export", "reindex"]),
        filters: filterSchema.default(() => filterSchema.parse({})),
      })
      .strict()
      .parse(req.body);
    if (input.type === "reindex" && !options.elasticUrl)
      return res.status(409).json({
        error: "請先設定 Elasticsearch，再建立索引",
        code: "SEARCH_NOT_CONFIGURED",
        requestId: res.locals.requestId,
      });
    const [{ n }] = await db.query<{ n: number }>(
      "SELECT COUNT(*) AS n FROM jobs_v2 WHERE status IN ('queued','running')",
    );
    if (Number(n) >= 5)
      return res.status(429).json({
        error: "背景任務已滿，請稍後再試",
        code: "QUEUE_FULL",
        requestId: res.locals.requestId,
      });
    const id = randomBytes(12).toString("hex");
    const time = new Date().toISOString();
    await db.query(
      "INSERT INTO jobs_v2(id,owner_id,type,status,filters,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [
        id,
        user(req).id,
        input.type,
        "queued",
        JSON.stringify(input.filters),
        time,
        time,
      ],
    );
    await audit(user(req), "create_job", id);
    res.status(202).json({ id, status: "queued" });
  });
  app.get("/api/jobs/:id/download", admin, async (req, res) => {
    const [job] = await db.query<Job>(
      "SELECT * FROM jobs_v2 WHERE id=$1 AND owner_id=$2",
      [String(req.params.id), user(req).id],
    );
    if (!job)
      return res.status(404).json({
        error: "找不到任務",
        code: "NOT_FOUND",
        requestId: res.locals.requestId,
      });
    if (job.status !== "completed" || job.type !== "export")
      return res.status(409).json({
        error: "檔案尚未就緒",
        code: "NOT_READY",
        requestId: res.locals.requestId,
      });
    const file = resolve(
      options.exportsDir || resolve(dataDir, "exports"),
      `${job.id}.csv`,
    );
    if (!existsSync(file))
      return res.status(410).json({
        error: "匯出檔案已不存在，請重新建立任務",
        code: "EXPORT_MISSING",
        requestId: res.locals.requestId,
      });
    await audit(user(req), "download_export", job.id);
    res.download(file, "pulse-logs.csv", { dotfiles: "allow" });
  });
  app.use("/api", (_req, res) =>
    res.status(404).json({
      error: "找不到 API 路徑",
      code: "NOT_FOUND",
      requestId: res.locals.requestId,
    }),
  );
  const dist = resolve(root, "dist");
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get("/{*path}", (_req, res) =>
      res.sendFile(resolve(dist, "index.html")),
    );
  }
  app.use(
    (
      error: Error & { status?: number; code?: string },
      _req: Request,
      res: Response,
      _next: NextFunction,
    ) => {
      void _next;
      const status =
        error instanceof z.ZodError
          ? 400
          : error.status && error.status >= 400 && error.status < 500
            ? error.status
            : 500;
      if (status >= 500 && options.log) console.error(error);
      res.status(status).json({
        error:
          status === 500
            ? "伺服器發生錯誤"
            : error instanceof z.ZodError
              ? "輸入格式不正確"
              : error.message,
        code:
          status === 500 ? "INTERNAL_ERROR" : error.code || "INVALID_REQUEST",
        requestId: res.locals.requestId,
        ...(error instanceof z.ZodError
          ? {
              details: error.issues.map((i) => ({
                path: i.path,
                message: i.message,
              })),
            }
          : {}),
      });
    },
  );
  return { app, explorer };
}
