import { existsSync, writeFileSync, appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
const file = resolve(root, ".env");
if (!existsSync(file))
  writeFileSync(
    file,
    `HOST=127.0.0.1\nPORT=3001\nAPP_ORIGIN=http://127.0.0.1:5173\nADMIN_PASSWORD=${randomBytes(18).toString("base64url")}\nVIEWER_PASSWORD=${randomBytes(18).toString("base64url")}\nPOSTGRES_PASSWORD=${randomBytes(18).toString("hex")}\n`,
  );
loadEnvFile(file);
if (!process.env.POSTGRES_PASSWORD) {
  const password = randomBytes(18).toString("hex");
  appendFileSync(file, `\nPOSTGRES_PASSWORD=${password}\n`);
  process.env.POSTGRES_PASSWORD = password;
}
await import("./seed.ts");
console.log(
  "Setup complete. Admin: admin@example.test; Viewer: viewer@example.test. Passwords are in .env (not included in downloads).",
);
