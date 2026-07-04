import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

export function ensureDataDirs(): void {
  for (const dir of [
    config.dataDir,
    config.uploadsDir,
    config.sourcesDir,
    config.pagesDir,
    config.exportsDir,
    config.logsDir,
    config.tmpDir
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function toPosixPath(value: string): string {
  return value.split(path.sep).join("/");
}

export function pageCacheDir(fingerprint: string): string {
  return path.join(config.pagesDir, fingerprint);
}

export function pageImagePath(fingerprint: string, pageNumber: number): string {
  const padded = String(pageNumber).padStart(4, "0");
  return path.join(pageCacheDir(fingerprint), `page-${padded}.webp`);
}

export function pageImageUrl(fingerprint: string, pageNumber: number): string {
  const padded = String(pageNumber).padStart(4, "0");
  return `/files/pages/${encodeURIComponent(fingerprint)}/page-${padded}.webp`;
}

export function exportDownloadUrl(jobId: string): string {
  return `/api/export/${encodeURIComponent(jobId)}/download`;
}
