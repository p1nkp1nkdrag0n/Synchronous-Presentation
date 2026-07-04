import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import type { ConversionProgressPayload, DocumentRecord } from "../shared/types.js";
import { config } from "./config.js";
import type { AppDb } from "./db.js";
import { pageCacheDir, pageImagePath } from "./fsPaths.js";
import { logger } from "./logger.js";
import { runJsonProcess } from "./processJson.js";

interface DonePayload extends Record<string, unknown> {
  event: "done";
  totalPages: number;
  width: number;
  height: number;
}

interface PagePayload extends Record<string, unknown> {
  event: "page";
  pageNumber: number;
  path: string;
  width: number;
  height: number;
  completedPages: number;
  totalPages: number;
}

function isPagePayload(payload: Record<string, unknown>): payload is PagePayload {
  return payload.event === "page" && typeof payload.pageNumber === "number";
}

function isDonePayload(payload: Record<string, unknown>): payload is DonePayload {
  return payload.event === "done" && typeof payload.totalPages === "number";
}

export class ConversionManager extends EventEmitter {
  private readonly active = new Set<string>();

  constructor(private readonly db: AppDb) {
    super();
  }

  start(document: DocumentRecord): void {
    if (document.status === "ready" || this.active.has(document.id)) {
      return;
    }
    this.active.add(document.id);
    void this.convert(document).finally(() => {
      this.active.delete(document.id);
    });
  }

  private emitProgress(payload: ConversionProgressPayload): void {
    this.emit("progress", payload);
  }

  private async convert(document: DocumentRecord): Promise<void> {
    const outDir = pageCacheDir(document.fingerprint);
    fs.mkdirSync(outDir, { recursive: true });
    this.db.updateDocumentStatus(document.id, "processing", { error: null });
    this.emitProgress({
      documentId: document.id,
      status: "processing",
      completedPages: 0,
      totalPages: document.pageCount,
      message: "开始转换"
    });

    try {
      let done: DonePayload | null = null;
      if (document.kind === "pdf") {
        done = await this.convertPdf(document, outDir);
      } else {
        done = await this.convertPpt(document, outDir);
      }
      this.db.updateDocumentStatus(document.id, "ready", {
        pageCount: done.totalPages,
        pageWidth: done.width,
        pageHeight: done.height,
        error: null
      });
      this.emitProgress({
        documentId: document.id,
        status: "ready",
        completedPages: done.totalPages,
        totalPages: done.totalPages,
        message: "转换完成"
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error("转换失败", { documentId: document.id, message });
      this.db.updateDocumentStatus(document.id, "failed", { error: message });
      this.emitProgress({
        documentId: document.id,
        status: "failed",
        completedPages: 0,
        totalPages: 0,
        message
      });
    }
  }

  private async convertPdf(document: DocumentRecord, outDir: string): Promise<DonePayload> {
    let done: DonePayload | null = null;
    await runJsonProcess(
      config.python,
      [
        path.join(config.rootDir, "scripts", "convert_pdf.py"),
        "--input",
        document.sourcePath,
        "--out-dir",
        outDir,
        "--width",
        String(config.pageWidth),
        "--quality",
        String(config.webpQuality),
        "--max-pages",
        String(config.maxPages)
      ],
      (payload) => {
        if (isPagePayload(payload)) {
          this.db.upsertPage({
            documentId: document.id,
            pageNumber: payload.pageNumber,
            imagePath: pageImagePath(document.fingerprint, payload.pageNumber),
            width: payload.width,
            height: payload.height,
            status: "ready"
          });
          this.emitProgress({
            documentId: document.id,
            status: "processing",
            completedPages: payload.completedPages,
            totalPages: payload.totalPages,
            message: `已转换 ${payload.completedPages}/${payload.totalPages} 页`
          });
        } else if (isDonePayload(payload)) {
          done = payload;
        }
      }
    );
    if (!done) {
      throw new Error("PDF 转换未返回完成信息");
    }
    return done;
  }

  private async convertPpt(document: DocumentRecord, outDir: string): Promise<DonePayload> {
    const pngDir = path.join(config.tmpDir, `${document.id}-ppt-png`);
    fs.rmSync(pngDir, { recursive: true, force: true });
    fs.mkdirSync(pngDir, { recursive: true });

    await runJsonProcess(
      "powershell",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        path.join(config.rootDir, "scripts", "convert_ppt.ps1"),
        "-InputPath",
        document.sourcePath,
        "-OutDir",
        pngDir,
        "-Width",
        String(config.pageWidth),
        "-MaxPages",
        String(config.maxPages)
      ],
      (payload) => {
        if (payload.event === "page") {
          this.emitProgress({
            documentId: document.id,
            status: "processing",
            completedPages: Number(payload.completedPages ?? 0),
            totalPages: Number(payload.totalPages ?? 0),
            message: `PowerPoint 导出 ${payload.completedPages}/${payload.totalPages} 页`
          });
        }
      }
    );

    let done: DonePayload | null = null;
    await runJsonProcess(
      config.python,
      [
        path.join(config.rootDir, "scripts", "normalize_images.py"),
        "--input-dir",
        pngDir,
        "--out-dir",
        outDir,
        "--width",
        String(config.pageWidth),
        "--quality",
        String(config.webpQuality),
        "--max-pages",
        String(config.maxPages)
      ],
      (payload) => {
        if (isPagePayload(payload)) {
          this.db.upsertPage({
            documentId: document.id,
            pageNumber: payload.pageNumber,
            imagePath: pageImagePath(document.fingerprint, payload.pageNumber),
            width: payload.width,
            height: payload.height,
            status: "ready"
          });
          this.emitProgress({
            documentId: document.id,
            status: "processing",
            completedPages: payload.completedPages,
            totalPages: payload.totalPages,
            message: `已生成页图 ${payload.completedPages}/${payload.totalPages} 页`
          });
        } else if (isDonePayload(payload)) {
          done = payload;
        }
      }
    );

    fs.rmSync(pngDir, { recursive: true, force: true });
    if (!done) {
      throw new Error("PPT 转换未返回完成信息");
    }
    return done;
  }
}
