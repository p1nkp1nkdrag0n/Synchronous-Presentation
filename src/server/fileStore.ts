import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DocumentKind } from "../shared/types.js";
import { config } from "./config.js";

export function inferDocumentKind(filename: string): DocumentKind {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".pdf") {
    return "pdf";
  }
  if (ext === ".ppt") {
    return "ppt";
  }
  if (ext === ".pptx") {
    return "pptx";
  }
  throw new Error("仅支持 PDF、PPT、PPTX 文件");
}

export function safeOriginalName(filename: string): string {
  return path.basename(filename).replace(/[^\p{L}\p{N}._ -]/gu, "_");
}

export function sourcePathForFingerprint(fingerprint: string, kind: DocumentKind): string {
  return path.join(config.sourcesDir, `${fingerprint}.${kind}`);
}

export function hashFile(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

export async function persistUploadedFile(tempPath: string, originalName: string): Promise<{
  fingerprint: string;
  kind: DocumentKind;
  sourcePath: string;
  sizeBytes: number;
}> {
  const kind = inferDocumentKind(originalName);
  const fingerprint = await hashFile(tempPath);
  const destination = sourcePathForFingerprint(fingerprint, kind);
  const stat = fs.statSync(tempPath);
  if (!fs.existsSync(destination)) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.renameSync(tempPath, destination);
  } else {
    fs.rmSync(tempPath, { force: true });
  }
  return { fingerprint, kind, sourcePath: destination, sizeBytes: stat.size };
}
