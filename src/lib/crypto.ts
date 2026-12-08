import { createHmac, randomBytes, timingSafeEqual, createHash } from "node:crypto";

/** SHA-256 hex digest. Used for API keys and approval tokens: only the hash is stored. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Constant-time comparison of two hex digests. Returns false on length mismatch instead of throwing. */
export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** Cryptographically random token, hex-encoded. `bytes` defaults to 32 (64 hex chars). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

/** Generate a new API key in the form `opsf_<64 hex chars>`. */
export function generateApiKey(): { plaintext: string; hash: string; prefix: string } {
  const secret = randomBytes(32).toString("hex");
  const plaintext = `opsf_${secret}`;
  return { plaintext, hash: sha256Hex(plaintext), prefix: plaintext.slice(0, 12) };
}

/**
 * HMAC-SHA256 signature for approval tokens. The secret must come from
 * AUTH_SECRET via env — never hardcode it.
 */
export function hmacSign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

export function hmacVerify(secret: string, payload: string, signature: string): boolean {
  const expected = hmacSign(secret, payload);
  return safeEqualHex(expected, signature);
}
