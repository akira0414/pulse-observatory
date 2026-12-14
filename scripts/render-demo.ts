const origin = process.env.RENDER_EXTERNAL_URL;
if (!origin) throw new Error("Set RENDER_EXTERNAL_URL for the Render demo");

process.env.APP_ORIGIN = origin;
process.env.COOKIE_SECURE = "true";
process.env.PUBLIC_DEMO = "true";

await import("./seed.ts");
await import("../server/worker-entry.ts");
await import("../server/index.ts");
