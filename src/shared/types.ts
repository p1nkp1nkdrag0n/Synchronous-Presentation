export type DocumentKind = "pdf" | "ppt" | "pptx";

export type ConversionStatus = "queued" | "processing" | "ready" | "failed";

export type ExportStatus = "queued" | "processing" | "ready" | "failed";

export type AnnotationTool = "pen" | "highlighter";

export type ClientTool = AnnotationTool | "eraser" | "pan";

export interface Point {
  x: number;
  y: number;
  t?: number;
  p?: number;
}

export interface DocumentRecord {
  id: string;
  fingerprint: string;
  originalName: string;
  kind: DocumentKind;
  sizeBytes: number;
  sourcePath: string;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  status: ConversionStatus;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PageAsset {
  id: string;
  documentId: string;
  pageNumber: number;
  imageUrl: string;
  imagePath: string;
  width: number;
  height: number;
  status: ConversionStatus;
}

export interface SessionRecord {
  id: string;
  documentId: string;
  title: string;
  currentPage: number;
  isActive: boolean;
  annotationsVisible: boolean;
  sourceDownloadEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
}

export interface AnnotationStroke {
  id: string;
  sessionId: string;
  pageNumber: number;
  authorId: string;
  authorName: string;
  authorColor: string;
  tool: AnnotationTool;
  color: string;
  width: number;
  points: Point[];
  createdAt: string;
  deletedAt: string | null;
}

export interface Participant {
  id: string;
  name: string;
  color: string;
  isPresenter: boolean;
  connectedAt: string;
}

export interface ExportJob {
  id: string;
  sessionId: string;
  status: ExportStatus;
  path: string | null;
  downloadUrl: string | null;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AppSnapshot {
  setupConfigured: boolean;
  isPresenter: boolean;
  currentSession: SessionRecord | null;
  currentDocument: DocumentRecord | null;
  pages: PageAsset[];
  annotations: AnnotationStroke[];
  participants: Participant[];
  exportJobs: ExportJob[];
  server: {
    host: string;
    port: number;
    lanUrls: string[];
  };
}

export interface ConversionProgressPayload {
  documentId: string;
  status: ConversionStatus;
  completedPages: number;
  totalPages: number;
  message: string;
}

export interface CreateAnnotationPayload {
  pageNumber: number;
  authorId: string;
  authorName: string;
  authorColor: string;
  tool: AnnotationTool;
  color: string;
  width: number;
  points: Point[];
}

export interface DeleteAnnotationPayload {
  annotationId: string;
}

export interface ClearAnnotationsPayload {
  pageNumber?: number;
}

export interface PageChangePayload {
  pageNumber: number;
}
