import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppDb } from "./db.js";

let dir = "";
let db: AppDb;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "lan-presentation-db-"));
  db = new AppDb(path.join(dir, "test.sqlite"));
});

afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("AppDb", () => {
  it("creates sessions and restores active session state", () => {
    const doc = db.createDocument({
      fingerprint: "abc",
      originalName: "demo.pdf",
      kind: "pdf",
      sizeBytes: 10,
      sourcePath: path.join(dir, "demo.pdf")
    });
    const first = db.createSession(doc.id, "first");
    const second = db.createSession(doc.id, "second");
    expect(db.getSession(first.id)?.isActive).toBe(false);
    expect(db.getCurrentSession()?.session.id).toBe(second.id);
    db.activateSession(first.id);
    expect(db.getCurrentSession()?.session.id).toBe(first.id);
  });

  it("stores annotations, supports own undo, and page clear", () => {
    const doc = db.createDocument({
      fingerprint: "def",
      originalName: "demo.pdf",
      kind: "pdf",
      sizeBytes: 10,
      sourcePath: path.join(dir, "demo.pdf")
    });
    const session = db.createSession(doc.id, "demo");
    const first = db.addAnnotation({
      sessionId: session.id,
      pageNumber: 1,
      authorId: "a",
      authorName: "A",
      authorColor: "#0f766e",
      tool: "pen",
      color: "#0f766e",
      width: 5,
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.2, y: 0.2 }
      ]
    });
    db.addAnnotation({
      sessionId: session.id,
      pageNumber: 1,
      authorId: "b",
      authorName: "B",
      authorColor: "#2563eb",
      tool: "highlighter",
      color: "#2563eb",
      width: 12,
      points: [
        { x: 0.3, y: 0.3 },
        { x: 0.4, y: 0.4 }
      ]
    });
    const undone = db.deleteLastAnnotationByAuthor(session.id, "a");
    expect(undone?.id).toBe(first.id);
    expect(db.getAnnotationsForPage(session.id, 1)).toHaveLength(1);
    const deletedIds = db.clearAnnotations(session.id, 1);
    expect(deletedIds).toHaveLength(1);
    expect(db.getAnnotationsForPage(session.id, 1)).toHaveLength(0);
  });
});
