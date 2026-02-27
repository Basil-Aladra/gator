import fs from "fs";
import os from "os";
import path from "path";

export type Config = {
  dbUrl: string;
  currentUserName?: string;
};

export function setUser(userName: string): void {
  const cfg = readConfig();
  cfg.currentUserName = userName;
  writeConfig(cfg);
}

export function readConfig(): Config {
  const configPath = getConfigFilePath();
  const raw = fs.readFileSync(configPath, "utf-8");
  const parsed: unknown = JSON.parse(raw);
  return validateConfig(parsed);
}


function getConfigFilePath(): string {
  return path.join(os.homedir(), ".gatorconfig.json");
}

function writeConfig(cfg: Config): void {
  const configPath = getConfigFilePath();
  const jsonToSave = {
    db_url: cfg.dbUrl,
    current_user_name: cfg.currentUserName,
  };
  fs.writeFileSync(configPath, JSON.stringify(jsonToSave, null, 2), "utf-8");
}

function validateConfig(rawConfig: unknown): Config {
  if (rawConfig === null || typeof rawConfig !== "object") {
    throw new Error("Invalid config: not an object");
  }

  const rc = rawConfig as Record<string, unknown>;

  const dbUrl = rc["db_url"];
  if (typeof dbUrl !== "string" || dbUrl.length === 0) {
    throw new Error("Invalid config: db_url must be a non-empty string");
  }

  const currentUserName = rc["current_user_name"];
  if (currentUserName !== undefined && typeof currentUserName !== "string") {
    throw new Error("Invalid config: current_user_name must be a string if provided");
  }

  return {
    dbUrl,
    currentUserName: currentUserName as string | undefined,
  };
}
