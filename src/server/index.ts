import cookieParser from "cookie-parser";
import express, { type Request, type Response, type NextFunction } from "express";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import multer from "multer";
import { Server } from "socket.io";
import type {
  AppSnapshot,
  ClearAnnotationsPayload,
  CreateAnnotationPayload,
  DeleteAnnotationPayload,
  PageChangePayload,
  Participant
} from "../shared/types.js";
import {
  clearPresenterCookie,
  hasPresenterPin,
  isPresenterRequest,
  requirePresenter,
  setPresenterCookie,
  setPresenterPin,
  verifyPresenterPin
} from "./auth.js";
import { config, getLanUrls } from "./config.js";
import { ConversionManager } from "./conversion.js";
import { AppDb } from "./db.js";
import { ExportManager } from "./exporter.js";
import { persistUploadedFile, safeOriginalName } from "./fileStore.js";
import { ensureDataDirs } from "./fsPaths.js";
import { logger } from "./logger.js";

ensureDataDirs();

const db = new AppDb();
const conversion = new ConversionManager(db);
const exporter = new ExportManager(db);
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 8 * 1024 * 1024
});

const participants = new Map<string, Participant>();
const upload = multer({
  dest: config.uploadsDir,
  limits: {
    fileSize: config.maxUploadBytes
  }
});

app.use(cookieParser(config.cookieSecret));
app.use(express.json({ limit: "2mb" }));
app.use("/files/pages", express.static(config.pagesDir));

function asyncRoute(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

function buildSnapshot(isPresenter: boolean): AppSnapshot {
  const current = db.getCurrentSession();
  const pages = current ? db.getPagesForDocument(current.document.id) : [];
  const annotations = current ? db.getAnnotationsForSession(current.session.id) : [];
  const exportJobs = current ? db.getExportJobsForSession(current.session.id) : [];
  return {
    setupConfigured: hasPresenterPin(db),
    isPresenter,
    currentSession: current?.session ?? null,
    currentDocument: current?.document ?? null,
    pages,
    annotations,
    participants: [...participants.values()],
    exportJobs,
    server: {
      host: config.host,
      port: config.port,
      lanUrls: getLanUrls(config.port)
    }
  };
}

function broadcastSnapshot(): void {
  for (const socket of io.sockets.sockets.values()) {
    const isPresenter = isPresenterCookie(socket.handshake.headers.cookie);
    socket.emit("state:snapshot", buildSnapshot(isPresenter));
  }
}

function isPresenterCookie(cookieHeader: string | undefined): boolean {
  const raw = parseCookies(cookieHeader).presenter;
  if (!raw) {
    return false;
  }
  const decoded = decodeURIComponent(raw);
  const signed = cookieParser.signedCookie(decoded, config.cookieSecret);
  return signed === "1";
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of cookieHeader?.split(";") ?? []) {
    const index = part.indexOf("=");
    if (index === -1) {
      continue;
    }
    result[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return result;
}

function currentOrThrow() {
  const current = db.getCurrentSession();
  if (!current) {
    throw new HttpError(404, "当前没有讲演会话");
  }
  return current;
}

function clampPage(pageNumber: number, maxPage: number): number {
  const page = Number.isFinite(pageNumber) ? Math.trunc(pageNumber) : 1;
  return Math.max(1, Math.min(Math.max(1, maxPage), page));
}

function validateAnnotation(input: CreateAnnotationPayload): void {
  if (!["pen", "highlighter"].includes(input.tool)) {
    throw new HttpError(400, "批注工具无效");
  }
  if (!Array.isArray(input.points) || input.points.length < 2 || input.points.length > 10000) {
    throw new HttpError(400, "批注点数量无效");
  }
  for (const point of input.points) {
    if (
      typeof point.x !== "number" ||
      typeof point.y !== "number" ||
      point.x < 0 ||
      point.x > 1 ||
      point.y < 0 ||
      point.y > 1
    ) {
      throw new HttpError(400, "批注坐标无效");
    }
  }
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

app.get("/api/setup", (req, res) => {
  res.json({ configured: hasPresenterPin(db), isPresenter: isPresenterRequest(req) });
});

app.post("/api/setup", (req, res) => {
  if (hasPresenterPin(db)) {
    res.status(409).json({ error: "主持人 PIN 已设置" });
    return;
  }
  const pin = String(req.body?.pin ?? "");
  setPresenterPin(db, pin);
  setPresenterCookie(res);
  res.json({ ok: true });
});

app.post("/api/auth/presenter", (req, res) => {
  const pin = String(req.body?.pin ?? "");
  if (!verifyPresenterPin(db, pin)) {
    res.status(401).json({ error: "PIN 不正确" });
    return;
  }
  setPresenterCookie(res);
  res.json({ ok: true });
});

app.post("/api/auth/logout", (req, res) => {
  clearPresenterCookie(res);
  res.json({ ok: true });
});

app.get("/api/session/current", (req, res) => {
  res.json(buildSnapshot(isPresenterRequest(req)));
});

app.post(
  "/api/files/upload",
  requirePresenter,
  upload.single("file"),
  asyncRoute(async (req, res) => {
    if (!req.file) {
      throw new HttpError(400, "没有收到文件");
    }
    const originalName = safeOriginalName(req.file.originalname);
    const persisted = await persistUploadedFile(req.file.path, originalName);
    let document = db.getDocumentByFingerprint(persisted.fingerprint);
    if (!document) {
      document = db.createDocument({
        fingerprint: persisted.fingerprint,
        originalName,
        kind: persisted.kind,
        sizeBytes: persisted.sizeBytes,
        sourcePath: persisted.sourcePath
      });
    }
    const session = db.createSession(document.id, originalName);
    logger.info("打开文件", { documentId: document.id, sessionId: session.id, originalName });
    conversion.start(document);
    io.emit("session:changed", { session, document });
    broadcastSnapshot();
    res.json(buildSnapshot(true));
  })
);

app.get("/api/sessions", requirePresenter, (req, res) => {
  res.json({ sessions: db.getSessions() });
});

app.post("/api/sessions/:id/restore", requirePresenter, (req, res) => {
  const bundle = db.activateSession(String(req.params.id));
  io.emit("session:changed", bundle);
  broadcastSnapshot();
  res.json(buildSnapshot(true));
});

app.post("/api/session/current/page", requirePresenter, (req, res) => {
  const { session, document } = currentOrThrow();
  const pages = db.getPagesForDocument(document.id);
  const maxPage = document.pageCount || pages.length || 1;
  const pageNumber = clampPage(Number(req.body?.pageNumber ?? 1), maxPage);
  const next = db.setCurrentPage(session.id, pageNumber);
  io.emit("page:changed", { pageNumber: next.currentPage });
  res.json({ session: next });
});

app.post("/api/session/current/annotations-visible", requirePresenter, (req, res) => {
  const { session } = currentOrThrow();
  const visible = Boolean(req.body?.visible);
  const next = db.setAnnotationsVisible(session.id, visible);
  io.emit("annotations:visibility", { visible });
  res.json({ session: next });
});

app.post("/api/session/current/source-download", requirePresenter, (req, res) => {
  const { session } = currentOrThrow();
  const enabled = Boolean(req.body?.enabled);
  const next = db.setSourceDownloadEnabled(session.id, enabled);
  io.emit("sourceDownload:changed", { enabled });
  res.json({ session: next });
});

app.get("/api/annotations/:sessionId/:page", (req, res) => {
  const pageNumber = Number(req.params.page);
  res.json({ annotations: db.getAnnotationsForPage(String(req.params.sessionId), pageNumber) });
});

app.post("/api/export", requirePresenter, (req, res) => {
  const { session } = currentOrThrow();
  const job = exporter.createAndStart(session.id, (updated) => {
    io.emit("export:updated", updated);
    broadcastSnapshot();
  });
  io.emit("export:updated", job);
  res.json({ job });
});

app.get("/api/export/:jobId/download", requirePresenter, (req, res) => {
  const job = db.getExportJob(String(req.params.jobId));
  if (!job || job.status !== "ready" || !job.path) {
    res.status(404).json({ error: "导出文件不存在" });
    return;
  }
  res.download(job.path);
});

app.get("/api/download/source", (req, res) => {
  const { session, document } = currentOrThrow();
  if (!session.sourceDownloadEnabled && !isPresenterRequest(req)) {
    res.status(403).json({ error: "主持人未开放原件下载" });
    return;
  }
  res.download(document.sourcePath, document.originalName);
});

app.get("/api/status", requirePresenter, (req, res) => {
  res.json({
    ...db.getStatusCounts(),
    lanUrls: getLanUrls(config.port),
    dataDir: config.dataDir,
    powerpointConfigured: fs.existsSync(config.powerpointExe),
    current: db.getCurrentSession()
  });
});

conversion.on("progress", (payload) => {
  io.emit("conversion:progress", payload);
  if (payload.status === "ready" || payload.status === "failed") {
    broadcastSnapshot();
  }
});

io.on("connection", (socket) => {
  const auth = socket.handshake.auth as Partial<Participant> | undefined;
  const participant: Participant = {
    id: auth?.id || socket.id,
    name: auth?.name || "访客",
    color: auth?.color || "#0f766e",
    isPresenter: isPresenterCookie(socket.handshake.headers.cookie),
    connectedAt: new Date().toISOString()
  };
  participants.set(socket.id, participant);
  socket.emit("state:snapshot", buildSnapshot(participant.isPresenter));
  io.emit("participant:joined", participant);
  io.emit("participants:changed", [...participants.values()]);

  socket.on("participant:update", (payload: Partial<Participant>) => {
    const current = participants.get(socket.id);
    if (!current) {
      return;
    }
    const updated = {
      ...current,
      name: String(payload.name || current.name).slice(0, 24),
      color: String(payload.color || current.color).slice(0, 24)
    };
    participants.set(socket.id, updated);
    io.emit("participants:changed", [...participants.values()]);
  });

  socket.on("page:change", (payload: PageChangePayload, ack?: (response: unknown) => void) => {
    try {
      if (!isPresenterCookie(socket.handshake.headers.cookie)) {
        throw new HttpError(403, "需要主持人权限");
      }
      const { session, document } = currentOrThrow();
      const pages = db.getPagesForDocument(document.id);
      const maxPage = document.pageCount || pages.length || 1;
      const next = db.setCurrentPage(session.id, clampPage(payload.pageNumber, maxPage));
      io.emit("page:changed", { pageNumber: next.currentPage });
      ack?.({ ok: true, pageNumber: next.currentPage });
    } catch (error) {
      ack?.({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  socket.on("annotation:create", (payload: CreateAnnotationPayload, ack?: (response: unknown) => void) => {
    try {
      const { session } = currentOrThrow();
      validateAnnotation(payload);
      const stroke = db.addAnnotation({
        sessionId: session.id,
        pageNumber: payload.pageNumber,
        authorId: payload.authorId || participant.id,
        authorName: payload.authorName || participant.name,
        authorColor: payload.authorColor || participant.color,
        tool: payload.tool,
        color: payload.color,
        width: payload.width,
        points: payload.points
      });
      io.emit("annotation:created", stroke);
      ack?.({ ok: true, stroke });
    } catch (error) {
      ack?.({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  socket.on("annotation:delete", (payload: DeleteAnnotationPayload, ack?: (response: unknown) => void) => {
    const deleted = db.deleteAnnotation(payload.annotationId);
    if (deleted) {
      io.emit("annotation:deleted", { annotationId: deleted.id });
    }
    ack?.({ ok: true });
  });

  socket.on("annotation:undo", (payload: { authorId?: string }, ack?: (response: unknown) => void) => {
    try {
      const { session } = currentOrThrow();
      const deleted = db.deleteLastAnnotationByAuthor(session.id, payload.authorId || participant.id);
      if (deleted) {
        io.emit("annotation:deleted", { annotationId: deleted.id });
      }
      ack?.({ ok: true, annotationId: deleted?.id ?? null });
    } catch (error) {
      ack?.({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  socket.on("annotation:clear", (payload: ClearAnnotationsPayload, ack?: (response: unknown) => void) => {
    try {
      if (!isPresenterCookie(socket.handshake.headers.cookie)) {
        throw new HttpError(403, "需要主持人权限");
      }
      const { session } = currentOrThrow();
      const deletedIds = db.clearAnnotations(session.id, payload.pageNumber);
      io.emit("annotation:cleared", { pageNumber: payload.pageNumber, deletedIds });
      ack?.({ ok: true, deletedIds });
    } catch (error) {
      ack?.({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  socket.on("annotations:visibility", (payload: { visible: boolean }, ack?: (response: unknown) => void) => {
    try {
      if (!isPresenterCookie(socket.handshake.headers.cookie)) {
        throw new HttpError(403, "需要主持人权限");
      }
      const { session } = currentOrThrow();
      db.setAnnotationsVisible(session.id, Boolean(payload.visible));
      io.emit("annotations:visibility", { visible: Boolean(payload.visible) });
      ack?.({ ok: true });
    } catch (error) {
      ack?.({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  socket.on("disconnect", () => {
    const participantLeft = participants.get(socket.id);
    participants.delete(socket.id);
    if (participantLeft) {
      io.emit("participant:left", participantLeft);
      io.emit("participants:changed", [...participants.values()]);
    }
  });
});

const clientDist = path.join(config.rootDir, "dist", "client");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/.*/, (req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
    res.status(413).json({ error: "文件超过 200MB 上限" });
    return;
  }
  const status = err instanceof HttpError ? err.status : 500;
  const message = err instanceof Error ? err.message : "服务器错误";
  logger.error("请求失败", { path: req.path, status, message });
  res.status(status).json({ error: message });
});

server.listen(config.port, config.host, () => {
  logger.info(`服务已启动：http://127.0.0.1:${config.port}`);
  for (const url of getLanUrls(config.port)) {
    logger.info(`局域网访问地址：${url}`);
  }
  logger.info(`如局域网无法访问，请手动放行端口：netsh advfirewall firewall add rule name="LAN Presentation Sync" dir=in action=allow protocol=TCP localport=${config.port}`);
});
