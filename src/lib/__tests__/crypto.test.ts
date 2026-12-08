import { describe, expect, it } from "vitest";
import {
  generateApiKey,
  hmacSign,
  hmacVerify,
  randomToken,
  safeEqualHex,
  sha256Hex,
} from "../crypto";

describe("sha256Hex", () => {
  it("produces a deterministic 64-char hex digest", () => {
    const hash = sha256Hex("opsf_test");
    expect(hash).toHaveLength(64);
    expect(hash).toBe(sha256Hex("opsf_test"));
    expect(hash).not.toBe(sha256Hex("opsf_other"));
  });
});

describe("safeEqualHex", () => {
  it("compares equal strings as true and different ones as false", () => {
    expect(safeEqualHex("abc123", "abc123")).toBe(true);
    expect(safeEqualHex("abc123", "abc124")).toBe(false);
  });

  it("returns false on length mismatch instead of throwing", () => {
    expect(safeEqualHex("abc", "abcdef")).toBe(false);
  });
});

describe("generateApiKey", () => {
  it("returns a plaintext key, its hash, and a prefix — and the hash matches", () => {
    const { plaintext, hash, prefix } = generateApiKey();
    expect(plaintext.startsWith("opsf_")).toBe(true);
    expect(plaintext).toHaveLength(5 + 64);
    expect(hash).toBe(sha256Hex(plaintext));
    expect(prefix).toBe(plaintext.slice(0, 12));
  });

  it("generates unique keys on every call", () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a.plaintext).not.toBe(b.plaintext);
    expect(a.hash).not.toBe(b.hash);
  });
});

describe("randomToken", () => {
  it("returns hex of the requested byte length", () => {
    expect(randomToken(16)).toHaveLength(32);
    expect(randomToken(32)).toHaveLength(64);
    expect(randomToken(16)).not.toBe(randomToken(16));
  });
});

describe("hmacSign / hmacVerify", () => {
  it("verifies a signature made with the same secret and payload", () => {
    const signature = hmacSign("test-secret", "po-123.abc.999");
    expect(hmacVerify("test-secret", "po-123.abc.999", signature)).toBe(true);
  });

  it("rejects a wrong secret, a tampered payload, or a tampered signature", () => {
    const signature = hmacSign("test-secret", "po-123.abc.999");
    expect(hmacVerify("other-secret", "po-123.abc.999", signature)).toBe(false);
    expect(hmacVerify("test-secret", "po-123.xyz.999", signature)).toBe(false);
    expect(hmacVerify("test-secret", "po-123.abc.999", "0".repeat(64))).toBe(false);
  });
});
