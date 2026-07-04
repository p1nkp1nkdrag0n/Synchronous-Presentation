import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hashFile, inferDocumentKind } from "./fileStore.js";

describe("file store helpers", () => {
  it("detects supported document kinds", () => {
    expect(inferDocumentKind("demo.pdf")).toBe("pdf");
    expect(inferDocumentKind("demo.PPT")).toBe("ppt");
    expect(inferDocumentKind("demo.pptx")).toBe("pptx");
    expect(() => inferDocumentKind("demo.docx")).toThrow();
  });

  it("hashes file content deterministically", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lan-presentation-"));
    const file = path.join(dir, "a.pdf");
    fs.writeFileSync(file, "same-content");
    const first = await hashFile(file);
    const second = await hashFile(file);
    expect(first).toBe(second);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
