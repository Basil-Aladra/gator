import { defineConfig } from "drizzle-kit";
import fs from "fs";
import os from "os";
import path from "path";

type RawCfg = { db_url?: unknown };

function getDbUrl(): string {
  const p = path.join(os.homedir(), ".gatorconfig.json");
  const raw = fs.readFileSync(p, "utf-8");
  const parsed = JSON.parse(raw) as RawCfg;
  if (typeof parsed.db_url !== "string" || parsed.db_url.length === 0) {
    throw new Error("Invalid ~/.gatorconfig.json: missing db_url");
  }
  return parsed.db_url;
}

export default defineConfig({
  schema: "./src/schema.ts",
  out: "./src/lib/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: getDbUrl(),
  },
});
