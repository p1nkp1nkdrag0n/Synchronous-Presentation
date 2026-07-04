import dotenv from "dotenv";
import os from "node:os";
import path from "node:path";

dotenv.config();

const rootDir = process.cwd();
const dataDir = path.resolve(rootDir, process.env.DATA_DIR ?? "data");

export const config = {
  rootDir,
  host: process.env.HOST ?? "0.0.0.0",
  port: Number(process.env.PORT ?? 3000),
  dataDir,
  dbPath: path.join(dataDir, "app.sqlite"),
  uploadsDir: path.join(dataDir, "uploads"),
  sourcesDir: path.join(dataDir, "sources"),
  pagesDir: path.join(dataDir, "pages"),
  exportsDir: path.join(dataDir, "exports"),
  logsDir: path.join(dataDir, "logs"),
  tmpDir: path.join(dataDir, "tmp"),
  cookieSecret: process.env.COOKIE_SECRET ?? "dev-local-change-me",
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? "",
  python: process.env.PYTHON ?? "python",
  powerpointExe:
    process.env.POWERPOINT_EXE ??
    "C:\\Program Files\\Microsoft Office\\Root\\Office16\\POWERPNT.EXE",
  maxUploadBytes: 200 * 1024 * 1024,
  maxPages: 300,
  pageWidth: 1920,
  webpQuality: 90
};

export function getLanUrls(port = config.port): string[] {
  const urls = new Set<string>();
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        urls.add(`http://${entry.address}:${port}`);
      }
    }
  }
  urls.add(`http://127.0.0.1:${port}`);
  return [...urls];
}
