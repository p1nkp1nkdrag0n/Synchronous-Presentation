import { describe, expect, it } from "vitest";
import { hashPin, verifyPin } from "./auth.js";

describe("presenter pin hashing", () => {
  it("verifies a matching pin and rejects a wrong pin", () => {
    const { salt, hash } = hashPin("123456");
    expect(verifyPin("123456", salt, hash)).toBe(true);
    expect(verifyPin("654321", salt, hash)).toBe(false);
  });
});
