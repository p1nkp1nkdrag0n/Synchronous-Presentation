import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

type LogLevel = "info" | "warn" | "error";

function write(level: LogLevel, message: string, meta?: unknown): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    message,
    meta
  });
  const human = `[${level.toUpperCase()}] ${message}`;
  if (level === "error") {
    console.error(human, meta ?? "");
  } else if (level === "warn") {
    console.warn(human, meta ?? "");
  } else {
    console.log(human, meta ?? "");
  }
  fs.mkdirSync(config.logsDir, { recursive: true });
  fs.appendFileSync(path.join(config.logsDir, "app.log"), `${line}\n`, "utf8");
}

export const logger = {
  info: (message: string, meta?: unknown) => write("info", message, meta),
  warn: (message: string, meta?: unknown) => write("warn", message, meta),
  error: (message: string, meta?: unknown) => write("error", message, meta)
};
