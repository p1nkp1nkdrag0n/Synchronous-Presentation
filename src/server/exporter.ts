import fs from "node:fs";
import path from "node:path";
import type { ExportJob } from "../shared/types.js";
import { config } from "./config.js";
import type { AppDb } from "./db.js";
import { pageImagePath } from "./fsPaths.js";
import { logger } from "./logger.js";
import { runJsonProcess } from "./processJson.js";

export class ExportManager {
  private readonly active = new Set<string>();

  constructor(private readonly db: AppDb) {}

  createAndStart(sessionId: string, onDone: (job: ExportJob) => void): ExportJob {
    const job = this.db.createExportJob(sessionId);
    void this.run(job.id, onDone);
    return job;
  }

  private async run(jobId: string, onDone: (job: ExportJob) => void): Promise<void> {
    if (this.active.has(jobId)) {
      return;
    }
    this.active.add(jobId);
    try {
      const job = this.db.updateExportJob(jobId, "processing");
      const session = this.db.getSession(job.sessionId);
      if (!session) {
        throw new Error("会话不存在");
      }
      const document = this.db.getDocument(session.documentId);
      if (!document) {
        throw new Error("文档不存在");
      }
      const pages = this.db.getPagesForDocument(document.id);
      if (pages.length === 0) {
        throw new Error("没有可导出的页面");
      }
      const annotations = this.db.getAnnotationsForSession(session.id);
      const manifestPath = path.join(config.tmpDir, `${jobId}-export.json`);
      const outputPath = path.join(config.exportsDir, `${safeFileStem(session.title)}-${jobId.slice(0, 8)}.pdf`);
      fs.writeFileSync(
        manifestPath,
        JSON.stringify(
          {
            pages: pages.map((page) => ({
              pageNumber: page.pageNumber,
              imagePath: pageImagePath(document.fingerprint, page.pageNumber),
              width: page.width,
              height: page.height
            })),
            annotations
          },
          null,
          2
        ),
        "utf8"
      );
      await runJsonProcess(config.python, [
        path.join(config.rootDir, "scripts", "export_annotated_pdf.py"),
        "--manifest",
        manifestPath,
        "--output",
        outputPath
      ]);
      fs.rmSync(manifestPath, { force: true });
      onDone(this.db.updateExportJob(jobId, "ready", { path: outputPath, error: null }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error("导出失败", { jobId, message });
      onDone(this.db.updateExportJob(jobId, "failed", { error: message }));
    } finally {
      this.active.delete(jobId);
    }
  }
}

function safeFileStem(value: string): string {
  return value.replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/\s+/g, "_").slice(0, 80) || "annotated";
}
