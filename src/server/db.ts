import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  AnnotationStroke,
  ConversionStatus,
  DocumentKind,
  DocumentRecord,
  ExportJob,
  ExportStatus,
  PageAsset,
  Point,
  SessionRecord
} from "../shared/types.js";
import { config } from "./config.js";
import { exportDownloadUrl, pageImageUrl } from "./fsPaths.js";

type DbValue = string | number | null;

interface DocumentRow {
  id: string;
  fingerprint: string;
  original_name: string;
  kind: DocumentKind;
  size_bytes: number;
  source_path: string;
  page_count: number;
  page_width: number;
  page_height: number;
  status: ConversionStatus;
  error: string | null;
  created_at: string;
  updated_at: string;
}

interface SessionRow {
  id: string;
  document_id: string;
  title: string;
  current_page: number;
  is_active: number;
  annotations_visible: number;
  source_download_enabled: number;
  created_at: string;
  updated_at: string;
  ended_at: string | null;
}

interface PageRow {
  id: string;
  document_id: string;
  fingerprint: string;
  page_number: number;
  image_path: string;
  width: number;
  height: number;
  status: ConversionStatus;
}

interface AnnotationRow {
  id: string;
  session_id: string;
  page_number: number;
  author_id: string;
  author_name: string;
  author_color: string;
  tool: "pen" | "highlighter";
  color: string;
  width: number;
  points_json: string;
  created_at: string;
  deleted_at: string | null;
}

interface ExportJobRow {
  id: string;
  session_id: string;
  status: ExportStatus;
  path: string | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface CurrentSessionBundle {
  session: SessionRecord;
  document: DocumentRecord;
}

function now(): string {
  return new Date().toISOString();
}

function id(): string {
  return crypto.randomUUID();
}

function mapDocument(row: DocumentRow): DocumentRecord {
  return {
    id: row.id,
    fingerprint: row.fingerprint,
    originalName: row.original_name,
    kind: row.kind,
    sizeBytes: row.size_bytes,
    sourcePath: row.source_path,
    pageCount: row.page_count,
    pageWidth: row.page_width,
    pageHeight: row.page_height,
    status: row.status,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapSession(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    documentId: row.document_id,
    title: row.title,
    currentPage: row.current_page,
    isActive: Boolean(row.is_active),
    annotationsVisible: Boolean(row.annotations_visible),
    sourceDownloadEnabled: Boolean(row.source_download_enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    endedAt: row.ended_at
  };
}

function mapPage(row: PageRow): PageAsset {
  return {
    id: row.id,
    documentId: row.document_id,
    pageNumber: row.page_number,
    imageUrl: pageImageUrl(row.fingerprint, row.page_number),
    imagePath: row.image_path,
    width: row.width,
    height: row.height,
    status: row.status
  };
}

function mapAnnotation(row: AnnotationRow): AnnotationStroke {
  return {
    id: row.id,
    sessionId: row.session_id,
    pageNumber: row.page_number,
    authorId: row.author_id,
    authorName: row.author_name,
    authorColor: row.author_color,
    tool: row.tool,
    color: row.color,
    width: row.width,
    points: JSON.parse(row.points_json) as Point[],
    createdAt: row.created_at,
    deletedAt: row.deleted_at
  };
}

function mapExportJob(row: ExportJobRow): ExportJob {
  return {
    id: row.id,
    sessionId: row.session_id,
    status: row.status,
    path: row.path,
    downloadUrl: row.status === "ready" ? exportDownloadUrl(row.id) : null,
    error: row.error,
    createdAt: row.created_at,
    completedAt: row.completed_at
  };
}

export class AppDb {
  readonly db: DatabaseSync;

  constructor(dbPath = config.dbPath) {
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  close(): void {
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        fingerprint TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('pdf', 'ppt', 'pptx')),
        size_bytes INTEGER NOT NULL,
        source_path TEXT NOT NULL,
        page_count INTEGER NOT NULL DEFAULT 0,
        page_width INTEGER NOT NULL DEFAULT 0,
        page_height INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'ready', 'failed')),
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pages (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        page_number INTEGER NOT NULL,
        image_path TEXT NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'ready', 'failed')),
        UNIQUE(document_id, page_number)
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        current_page INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 0,
        annotations_visible INTEGER NOT NULL DEFAULT 1,
        source_download_enabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        ended_at TEXT
      );

      CREATE TABLE IF NOT EXISTS annotations (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        page_number INTEGER NOT NULL,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_color TEXT NOT NULL,
        tool TEXT NOT NULL CHECK (tool IN ('pen', 'highlighter')),
        color TEXT NOT NULL,
        width REAL NOT NULL,
        points_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE TABLE IF NOT EXISTS export_jobs (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'ready', 'failed')),
        path TEXT,
        error TEXT,
        created_at TEXT NOT NULL,
        completed_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_pages_document ON pages(document_id, page_number);
      CREATE INDEX IF NOT EXISTS idx_sessions_active ON sessions(is_active);
      CREATE INDEX IF NOT EXISTS idx_annotations_session_page ON annotations(session_id, page_number, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_export_jobs_session ON export_jobs(session_id, created_at);
    `);
  }

  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const result = fn();
      this.db.exec("COMMIT;");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  getSetting(key: string): string | null {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  }

  setSetting(key: string, value: string): void {
    this.db
      .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }

  createDocument(input: {
    fingerprint: string;
    originalName: string;
    kind: DocumentKind;
    sizeBytes: number;
    sourcePath: string;
  }): DocumentRecord {
    const created = now();
    const documentId = id();
    this.db
      .prepare(
        `INSERT INTO documents
          (id, fingerprint, original_name, kind, size_bytes, source_path, page_count, page_width, page_height, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 'queued', ?, ?)`
      )
      .run(
        documentId,
        input.fingerprint,
        input.originalName,
        input.kind,
        input.sizeBytes,
        input.sourcePath,
        created,
        created
      );
    return this.getDocument(documentId)!;
  }

  getDocument(idValue: string): DocumentRecord | null {
    const row = this.db.prepare("SELECT * FROM documents WHERE id = ?").get(idValue) as
      | DocumentRow
      | undefined;
    return row ? mapDocument(row) : null;
  }

  getDocumentByFingerprint(fingerprint: string): DocumentRecord | null {
    const row = this.db
      .prepare("SELECT * FROM documents WHERE fingerprint = ?")
      .get(fingerprint) as DocumentRow | undefined;
    return row ? mapDocument(row) : null;
  }

  updateDocumentStatus(
    documentId: string,
    status: ConversionStatus,
    fields: Partial<Pick<DocumentRecord, "pageCount" | "pageWidth" | "pageHeight" | "error">> = {}
  ): DocumentRecord {
    const existing = this.getDocument(documentId);
    if (!existing) {
      throw new Error("文档不存在");
    }
    this.db
      .prepare(
        `UPDATE documents
         SET status = ?, page_count = ?, page_width = ?, page_height = ?, error = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        status,
        fields.pageCount ?? existing.pageCount,
        fields.pageWidth ?? existing.pageWidth,
        fields.pageHeight ?? existing.pageHeight,
        fields.error ?? null,
        now(),
        documentId
      );
    return this.getDocument(documentId)!;
  }

  upsertPage(input: {
    documentId: string;
    pageNumber: number;
    imagePath: string;
    width: number;
    height: number;
    status: ConversionStatus;
  }): PageAsset {
    const pageId = id();
    this.db
      .prepare(
        `INSERT INTO pages (id, document_id, page_number, image_path, width, height, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(document_id, page_number) DO UPDATE SET
           image_path = excluded.image_path,
           width = excluded.width,
           height = excluded.height,
           status = excluded.status`
      )
      .run(
        pageId,
        input.documentId,
        input.pageNumber,
        input.imagePath,
        input.width,
        input.height,
        input.status
      );
    return this.getPagesForDocument(input.documentId).find((page) => page.pageNumber === input.pageNumber)!;
  }

  getPagesForDocument(documentId: string): PageAsset[] {
    const rows = this.db
      .prepare(
        `SELECT pages.*, documents.fingerprint
         FROM pages
         JOIN documents ON documents.id = pages.document_id
         WHERE document_id = ?
         ORDER BY page_number ASC`
      )
      .all(documentId) as unknown as PageRow[];
    return rows.map(mapPage);
  }

  createSession(documentId: string, title: string): SessionRecord {
    return this.transaction(() => {
      const ended = now();
      this.db
        .prepare("UPDATE sessions SET is_active = 0, ended_at = COALESCE(ended_at, ?), updated_at = ? WHERE is_active = 1")
        .run(ended, ended);
      const sessionId = id();
      this.db
        .prepare(
          `INSERT INTO sessions
            (id, document_id, title, current_page, is_active, annotations_visible, source_download_enabled, created_at, updated_at)
           VALUES (?, ?, ?, 1, 1, 1, 0, ?, ?)`
        )
        .run(sessionId, documentId, title, ended, ended);
      return this.getSession(sessionId)!;
    });
  }

  activateSession(sessionId: string): CurrentSessionBundle {
    return this.transaction(() => {
      const timestamp = now();
      this.db
        .prepare("UPDATE sessions SET is_active = 0, ended_at = COALESCE(ended_at, ?), updated_at = ? WHERE is_active = 1")
        .run(timestamp, timestamp);
      this.db
        .prepare("UPDATE sessions SET is_active = 1, ended_at = NULL, updated_at = ? WHERE id = ?")
        .run(timestamp, sessionId);
      const bundle = this.getCurrentSession();
      if (!bundle) {
        throw new Error("无法恢复历史会话");
      }
      return bundle;
    });
  }

  getSession(sessionId: string): SessionRecord | null {
    const row = this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId) as
      | SessionRow
      | undefined;
    return row ? mapSession(row) : null;
  }

  getSessions(): Array<SessionRecord & { documentName: string; documentStatus: ConversionStatus }> {
    const rows = this.db
      .prepare(
        `SELECT sessions.*, documents.original_name AS document_name, documents.status AS document_status
         FROM sessions
         JOIN documents ON documents.id = sessions.document_id
         ORDER BY sessions.updated_at DESC`
      )
      .all() as unknown as Array<SessionRow & { document_name: string; document_status: ConversionStatus }>;
    return rows.map((row) => ({
      ...mapSession(row),
      documentName: row.document_name,
      documentStatus: row.document_status
    }));
  }

  getCurrentSession(): CurrentSessionBundle | null {
    const row = this.db
      .prepare(
        `SELECT
          sessions.id AS session_id,
          sessions.document_id AS session_document_id,
          sessions.title AS session_title,
          sessions.current_page,
          sessions.is_active,
          sessions.annotations_visible,
          sessions.source_download_enabled,
          sessions.created_at AS session_created_at,
          sessions.updated_at AS session_updated_at,
          sessions.ended_at,
          documents.*
         FROM sessions
         JOIN documents ON documents.id = sessions.document_id
         WHERE sessions.is_active = 1
         ORDER BY sessions.updated_at DESC
         LIMIT 1`
      )
      .get() as
      | (DocumentRow & {
          session_id: string;
          session_document_id: string;
          session_title: string;
          current_page: number;
          is_active: number;
          annotations_visible: number;
          source_download_enabled: number;
          session_created_at: string;
          session_updated_at: string;
          ended_at: string | null;
        })
      | undefined;
    if (!row) {
      return null;
    }
    return {
      session: mapSession({
        id: row.session_id,
        document_id: row.session_document_id,
        title: row.session_title,
        current_page: row.current_page,
        is_active: row.is_active,
        annotations_visible: row.annotations_visible,
        source_download_enabled: row.source_download_enabled,
        created_at: row.session_created_at,
        updated_at: row.session_updated_at,
        ended_at: row.ended_at
      }),
      document: mapDocument(row)
    };
  }

  setCurrentPage(sessionId: string, pageNumber: number): SessionRecord {
    this.db
      .prepare("UPDATE sessions SET current_page = ?, updated_at = ? WHERE id = ?")
      .run(pageNumber, now(), sessionId);
    return this.getSession(sessionId)!;
  }

  setAnnotationsVisible(sessionId: string, visible: boolean): SessionRecord {
    this.db
      .prepare("UPDATE sessions SET annotations_visible = ?, updated_at = ? WHERE id = ?")
      .run(visible ? 1 : 0, now(), sessionId);
    return this.getSession(sessionId)!;
  }

  setSourceDownloadEnabled(sessionId: string, enabled: boolean): SessionRecord {
    this.db
      .prepare("UPDATE sessions SET source_download_enabled = ?, updated_at = ? WHERE id = ?")
      .run(enabled ? 1 : 0, now(), sessionId);
    return this.getSession(sessionId)!;
  }

  addAnnotation(input: Omit<AnnotationStroke, "id" | "createdAt" | "deletedAt">): AnnotationStroke {
    const annotationId = id();
    const created = now();
    this.db
      .prepare(
        `INSERT INTO annotations
          (id, session_id, page_number, author_id, author_name, author_color, tool, color, width, points_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        annotationId,
        input.sessionId,
        input.pageNumber,
        input.authorId,
        input.authorName,
        input.authorColor,
        input.tool,
        input.color,
        input.width,
        JSON.stringify(input.points),
        created
      );
    return this.getAnnotation(annotationId)!;
  }

  getAnnotation(annotationId: string): AnnotationStroke | null {
    const row = this.db.prepare("SELECT * FROM annotations WHERE id = ?").get(annotationId) as
      | AnnotationRow
      | undefined;
    return row ? mapAnnotation(row) : null;
  }

  getAnnotationsForSession(sessionId: string): AnnotationStroke[] {
    const rows = this.db
      .prepare("SELECT * FROM annotations WHERE session_id = ? AND deleted_at IS NULL ORDER BY created_at ASC")
      .all(sessionId) as unknown as AnnotationRow[];
    return rows.map(mapAnnotation);
  }

  getAnnotationsForPage(sessionId: string, pageNumber: number): AnnotationStroke[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM annotations WHERE session_id = ? AND page_number = ? AND deleted_at IS NULL ORDER BY created_at ASC"
      )
      .all(sessionId, pageNumber) as unknown as AnnotationRow[];
    return rows.map(mapAnnotation);
  }

  deleteAnnotation(annotationId: string): AnnotationStroke | null {
    const deleted = now();
    this.db
      .prepare("UPDATE annotations SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL")
      .run(deleted, annotationId);
    return this.getAnnotation(annotationId);
  }

  deleteLastAnnotationByAuthor(sessionId: string, authorId: string): AnnotationStroke | null {
    const row = this.db
      .prepare(
        `SELECT * FROM annotations
         WHERE session_id = ? AND author_id = ? AND deleted_at IS NULL
         ORDER BY created_at DESC
         LIMIT 1`
      )
      .get(sessionId, authorId) as AnnotationRow | undefined;
    if (!row) {
      return null;
    }
    return this.deleteAnnotation(row.id);
  }

  clearAnnotations(sessionId: string, pageNumber?: number): string[] {
    const params: DbValue[] = [sessionId];
    let where = "session_id = ? AND deleted_at IS NULL";
    if (pageNumber) {
      where += " AND page_number = ?";
      params.push(pageNumber);
    }
    const rows = this.db
      .prepare(`SELECT id FROM annotations WHERE ${where}`)
      .all(...params) as unknown as Array<{ id: string }>;
    if (rows.length === 0) {
      return [];
    }
    const deleted = now();
    this.db.prepare(`UPDATE annotations SET deleted_at = ? WHERE ${where}`).run(deleted, ...params);
    return rows.map((row) => row.id);
  }

  createExportJob(sessionId: string): ExportJob {
    const jobId = id();
    const created = now();
    this.db
      .prepare("INSERT INTO export_jobs (id, session_id, status, created_at) VALUES (?, ?, 'queued', ?)")
      .run(jobId, sessionId, created);
    return this.getExportJob(jobId)!;
  }

  updateExportJob(jobId: string, status: ExportStatus, fields: { path?: string | null; error?: string | null } = {}): ExportJob {
    this.db
      .prepare(
        `UPDATE export_jobs
         SET status = ?, path = COALESCE(?, path), error = ?, completed_at = CASE WHEN ? IN ('ready', 'failed') THEN ? ELSE completed_at END
         WHERE id = ?`
      )
      .run(status, fields.path ?? null, fields.error ?? null, status, now(), jobId);
    return this.getExportJob(jobId)!;
  }

  getExportJob(jobId: string): ExportJob | null {
    const row = this.db.prepare("SELECT * FROM export_jobs WHERE id = ?").get(jobId) as
      | ExportJobRow
      | undefined;
    return row ? mapExportJob(row) : null;
  }

  getExportJobsForSession(sessionId: string): ExportJob[] {
    const rows = this.db
      .prepare("SELECT * FROM export_jobs WHERE session_id = ? ORDER BY created_at DESC LIMIT 10")
      .all(sessionId) as unknown as ExportJobRow[];
    return rows.map(mapExportJob);
  }

  getStatusCounts(): {
    sessions: number;
    documents: number;
    annotations: number;
    bytesInDataDir: number;
  } {
    const sessions = this.db.prepare("SELECT COUNT(*) AS count FROM sessions").get() as { count: number };
    const documents = this.db.prepare("SELECT COUNT(*) AS count FROM documents").get() as { count: number };
    const annotations = this.db
      .prepare("SELECT COUNT(*) AS count FROM annotations WHERE deleted_at IS NULL")
      .get() as { count: number };
    return {
      sessions: sessions.count,
      documents: documents.count,
      annotations: annotations.count,
      bytesInDataDir: getDirSize(config.dataDir)
    };
  }
}

function getDirSize(dir: string): number {
  let total = 0;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        total += getDirSize(full);
      } else if (entry.isFile()) {
        total += fs.statSync(full).size;
      }
    }
  } catch {
    return total;
  }
  return total;
}
